import { localizedUrl } from '@argus/config';
import { createTranslator } from '@argus/i18n';
import { encodeId, type Market } from '@argus/types';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ENV, perMarket, type Env } from '../config/env.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { NotificationsService } from '../notifications/notifications.service.js';

/** Tek taramada işlenen en fazla takip (kalanlar ertesi gün; en eskisi önce). */
export const FOLLOW_DIGEST_BATCH = 20_000;

interface FollowRow {
  readonly userId: string;
  readonly sellerId: string;
  /** Açık mağazanın adresi; mağazası olmayan satıcıda boş. */
  readonly slug: string | null;
  readonly name: string;
  readonly active: boolean;
  readonly count: number;
}

/**
 * Takip edilen mağaza ve satıcıların yeni ilanları (giydirme d1, ADR-0099; satıcılar ADR-0133):
 * günde bir kez, kullanıcı başına tek bildirim. Takipten (ya da son özetten) sonra yayınlanan etkin
 * ilanlar sayılır. Aboneliği biten mağaza özete girmez; işlenen bütün takiplerin zamanı ilerletilir.
 */
@Injectable()
export class StoreFollowDigestService {
  private readonly logger = new Logger(StoreFollowDigestService.name);

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly databases: DatabaseRouter,
    private readonly notifications: NotificationsService,
  ) {}

  private stores(market: Market, now: Date): Promise<FollowRow[]> {
    return this.databases.db(market).$queryRaw<FollowRow[]>`
      SELECT f."userId", f."storeUserId" AS "sellerId", s."slug", s."name",
        (owner."status" IN ('ACTIVE', 'RESTRICTED') AND EXISTS (
          SELECT 1 FROM "StoreSubscription" sub
          WHERE sub."userId" = f."storeUserId" AND sub."cancelledAt" IS NULL
            AND sub."endsAt" > ${now}
        )) AS "active",
        (SELECT count(*)::int FROM "Listing" l
          WHERE l."sellerId" = f."storeUserId" AND l."status" = 'ACTIVE'
            AND l."publishedAt" > COALESCE(f."lastNotifiedAt", f."createdAt")
            AND l."publishedAt" <= ${now}) AS "count"
      FROM "StoreFollow" f
      JOIN "User" u ON u."id" = f."userId"
      JOIN "Store" s ON s."userId" = f."storeUserId"
      JOIN "User" owner ON owner."id" = f."storeUserId"
      WHERE u."status" IN ('ACTIVE', 'RESTRICTED')
      ORDER BY COALESCE(f."lastNotifiedAt", f."createdAt"), f."userId", f."storeUserId"
      LIMIT ${FOLLOW_DIGEST_BATCH}`;
  }

  /** Satıcı sonradan mağaza açtıysa mağazasının adıyla ve sayfasıyla görünür. */
  private sellers(market: Market, now: Date): Promise<FollowRow[]> {
    return this.databases.db(market).$queryRaw<FollowRow[]>`
      SELECT f."userId", f."sellerId", s."slug",
        COALESCE(s."name", p."displayName", '') AS "name",
        (owner."status" IN ('ACTIVE', 'RESTRICTED') AND NOT EXISTS (
          SELECT 1 FROM "UserBlock" b
          WHERE (b."blockerId" = f."userId" AND b."blockedId" = f."sellerId")
            OR (b."blockerId" = f."sellerId" AND b."blockedId" = f."userId")
        )) AS "active",
        (SELECT count(*)::int FROM "Listing" l
          WHERE l."sellerId" = f."sellerId" AND l."status" = 'ACTIVE'
            AND l."publishedAt" > COALESCE(f."lastNotifiedAt", f."createdAt")
            AND l."publishedAt" <= ${now}) AS "count"
      FROM "SellerFollow" f
      JOIN "User" u ON u."id" = f."userId"
      JOIN "User" owner ON owner."id" = f."sellerId"
      LEFT JOIN "Profile" p ON p."userId" = f."sellerId"
      LEFT JOIN "Store" s ON s."userId" = f."sellerId" AND EXISTS (
        SELECT 1 FROM "StoreSubscription" sub
        WHERE sub."userId" = f."sellerId" AND sub."cancelledAt" IS NULL AND sub."endsAt" > ${now}
      )
      WHERE u."status" IN ('ACTIVE', 'RESTRICTED')
      ORDER BY COALESCE(f."lastNotifiedAt", f."createdAt"), f."userId", f."sellerId"
      LIMIT ${FOLLOW_DIGEST_BATCH}`;
  }

  /** Marketin özet taraması; bildirim alan kullanıcı sayısını döner. */
  async digest(market: Market, now = new Date()): Promise<number> {
    const [stores, sellers] = await Promise.all([
      this.stores(market, now),
      this.sellers(market, now),
    ]);
    const rows = [...stores, ...sellers];
    if (rows.length === 0) return 0;
    const db = this.databases.db(market);
    const byUser = new Map<string, FollowRow[]>();
    for (const row of rows) byUser.set(row.userId, [...(byUser.get(row.userId) ?? []), row]);
    const users = await db.user.findMany({
      where: { id: { in: [...byUser.keys()] } },
      select: { id: true, locale: true },
    });
    const baseUrl = perMarket(this.env, 'APP_BASE_URL', market);
    let sent = 0;
    for (const user of users) {
      const follows = byUser.get(user.id) ?? [];
      const ids = follows.map((f) => f.sellerId);
      // Önce zaman ilerletilir: tarama tekrar çalışırsa aynı ilanlar ikinci kez bildirilmez.
      const data = { lastNotifiedAt: now };
      await db.$transaction([
        db.storeFollow.updateMany({ where: { userId: user.id, storeUserId: { in: ids } }, data }),
        db.sellerFollow.updateMany({ where: { userId: user.id, sellerId: { in: ids } }, data }),
      ]);
      // Hem mağazası hem kendisi takip edilen satıcı bir kez yazılır.
      const found = [
        ...new Map(
          follows.filter((f) => f.active && f.count > 0).map((f) => [f.sellerId, f]),
        ).values(),
      ];
      if (found.length === 0) continue;
      const t = createTranslator(user.locale);
      const idOf = (f: FollowRow) => encodeId(market, f.sellerId);
      await this.notifications.notifySafely(
        { market, userId: user.id },
        {
          type: 'storeNewListings',
          data: {
            count: found.length,
            stores: found.flatMap((f) =>
              f.slug === null ? [] : [{ slug: f.slug, name: f.name, count: f.count }],
            ),
            sellers: found.flatMap((f) =>
              f.slug === null ? [{ id: idOf(f), name: f.name, count: f.count }] : [],
            ),
            items: found.map((f) => ({
              text: t('email.storeFollows.item', { name: f.name, count: f.count }),
              url:
                f.slug === null
                  ? localizedUrl(baseUrl, user.locale, 'userProfile', undefined, { id: idOf(f) })
                  : localizedUrl(baseUrl, user.locale, 'store', undefined, { slug: f.slug }),
            })),
          },
        },
      );
      sent++;
    }
    this.logger.log(`Takip özeti (${market}): ${rows.length} takip, ${sent} bildirim`);
    return sent;
  }
}
