import { getMarketConfig } from '@argus/config';
import { slugify } from '@argus/i18n';
import { listingSlugParam, type Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { localDate } from '../orders/deadlines.js';
import { isAway, returnAt, returnDays } from './holiday-rules.js';

/** Bir taramada biten en çok tatil; kalanı sonraki taramada. */
export const ENDED_BATCH = 100;
/** Bir satıcının dönüşünde haber verilen en çok kişi. */
export const RETURN_AUDIENCE_MAX = 1000;

/**
 * Tatil modu (ADR-0136): satıcı dönüş gününü seçer. İlanları listelerden çıkar ve satın alınamaz;
 * anında teslimli kod satışı sürer. Var olan siparişlerin süreleri işlemeye devam eder. Tatil
 * sırasında ilanı favorisine ekleyen alıcıya dönüşte haber verilir.
 */
@Injectable()
export class HolidayService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Satıcının ekranı: tatil, seçilebilecek günler ve bekleyen işler. */
  async get(auth: AuthUser, now = new Date()) {
    const { sellerHoliday, timeZone } = getMarketConfig(auth.market);
    const db = this.databases.db(auth.market);
    const [user, listings, openOrders] = await Promise.all([
      db.user.findUnique({ where: { id: auth.userId }, select: { awayUntil: true } }),
      db.listing.count({ where: { sellerId: auth.userId, status: 'ACTIVE' } }),
      // Ödemesi alınmış, satıcının göndermesini ya da teslim etmesini bekleyen siparişler.
      db.order.count({ where: { sellerId: auth.userId, status: 'PAID' } }),
    ]);
    const until = isAway(user?.awayUntil, now) ? user!.awayUntil! : null;
    return {
      enabled: sellerHoliday.enabled,
      until: until?.toISOString() ?? null,
      returnDay: until ? localDate(until, timeZone) : null,
      ...returnDays(now, timeZone, sellerHoliday.maxDays),
      listings,
      openOrders,
    };
  }

  /** Tatili başlatır ya da dönüş gününü değiştirir. */
  async start(auth: AuthUser, day: string, meta: RequestMeta, now = new Date()) {
    const { sellerHoliday, timeZone } = getMarketConfig(auth.market);
    if (!sellerHoliday.enabled) {
      throw new AppException('profile.errors.holidayDisabled', HttpStatus.FORBIDDEN);
    }
    const until = returnAt(day, now, timeZone, sellerHoliday.maxDays);
    if (!until) {
      throw new AppException('profile.errors.holidayDay', HttpStatus.BAD_REQUEST, {
        values: { days: sellerHoliday.maxDays },
        fields: [{ field: 'day', code: 'invalid_value' }],
      });
    }
    const db = this.databases.db(auth.market);
    await db.$transaction(async (tx) => {
      const user = await tx.user.findUniqueOrThrow({
        where: { id: auth.userId },
        select: { awayUntil: true, awaySince: true },
      });
      // Gün değişince tatilin başı kalır: arada favoriye ekleyenler de haber alır.
      const since = isAway(user.awayUntil, now) ? (user.awaySince ?? now) : now;
      await tx.user.update({
        where: { id: auth.userId },
        data: { awayUntil: until, awaySince: since },
      });
      await this.record(tx, auth, meta, { until: day });
    });
    return this.get(auth, now);
  }

  /** Erken dönüş: ilanlar hemen geri gelir, haber bekleyenlere bakım işi yazar. */
  async stop(auth: AuthUser, meta: RequestMeta, now = new Date()) {
    const db = this.databases.db(auth.market);
    await db.$transaction(async (tx) => {
      const { count } = await tx.user.updateMany({
        where: { id: auth.userId, awayUntil: { gt: now } },
        data: { awayUntil: now },
      });
      if (count > 0) await this.record(tx, auth, meta, { until: null });
    });
    return this.get(auth, now);
  }

  /** Süresi dolan tatilleri kapatır ve haber bekleyenlere bildirir; satıcı başına bir kez. */
  async end(market: Market, now = new Date()): Promise<number> {
    const db = this.databases.db(market);
    const ended = await db.user.findMany({
      where: { awayUntil: { lte: now } },
      select: {
        id: true,
        awayUntil: true,
        awaySince: true,
        profile: { select: { displayName: true } },
      },
      orderBy: { awayUntil: 'asc' },
      take: ENDED_BATCH,
    });
    let closed = 0;
    for (const seller of ended) {
      // Satıcı bu arada yeni tatile çıktıysa kapanmaz.
      const { count } = await db.user.updateMany({
        where: { id: seller.id, awayUntil: seller.awayUntil },
        data: { awayUntil: null, awaySince: null },
      });
      if (count === 0) continue;
      closed += 1;
      if (seller.awaySince) {
        await this.notifyReturn(market, seller.id, seller.profile?.displayName ?? '', {
          since: seller.awaySince,
          now,
        });
      }
    }
    return closed;
  }

  private async notifyReturn(
    market: Market,
    sellerId: string,
    seller: string,
    { since, now }: { readonly since: Date; readonly now: Date },
  ): Promise<void> {
    const db = this.databases.db(market);
    const favorites = await db.favorite.findMany({
      where: {
        createdAt: { gte: since, lte: now },
        listing: {
          sellerId,
          status: 'ACTIVE',
          seller: { status: { in: ['ACTIVE', 'RESTRICTED'] } },
        },
        user: { status: { in: ['ACTIVE', 'RESTRICTED'] } },
      },
      select: { userId: true, listing: { select: { id: true, title: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: RETURN_AUDIENCE_MAX,
    });
    // Birkaç ilanı ekleyene en son eklediği ilanla tek bildirim.
    const latest = new Map<string, { id: string; title: string }>();
    for (const { userId, listing } of favorites) {
      if (userId !== sellerId && !latest.has(userId)) latest.set(userId, listing);
    }
    if (latest.size === 0) return;
    const users = [...latest.keys()];
    const blocks = await db.userBlock.findMany({
      where: {
        blockedMarket: market,
        OR: [
          { blockerId: sellerId, blockedId: { in: users } },
          { blockerId: { in: users }, blockedId: sellerId },
        ],
      },
      select: { blockerId: true, blockedId: true },
    });
    for (const { blockerId, blockedId } of blocks) {
      latest.delete(blockerId === sellerId ? blockedId : blockerId);
    }
    for (const [userId, listing] of latest) {
      await this.notifications.notifySafely(
        { market, userId },
        {
          type: 'sellerBack',
          data: {
            listing: listingSlugParam(slugify(listing.title), listing.id),
            listingTitle: listing.title,
            seller,
          },
        },
      );
    }
  }

  private record(
    tx: Parameters<AuditService['record']>[0],
    auth: AuthUser,
    meta: RequestMeta,
    metadata: { readonly until: string | null },
  ) {
    return this.audit.record(tx, auth.market, {
      action: AUDIT_ACTIONS.holidayChanged,
      actorId: auth.userId,
      targetId: auth.userId,
      meta,
      metadata,
    });
  }
}
