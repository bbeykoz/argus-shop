import { randomInt } from 'node:crypto';
import {
  getMarketConfig,
  INVITE_ALPHABET,
  INVITE_CODE_LENGTH,
  normalizeInviteCode,
  PLATFORM_CODE_PREFIX,
} from '@argus/config';
import type { Market } from '@argus/types';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { Prisma } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { NotificationsService } from '../notifications/notifications.service.js';

const DAY = 86_400_000;
const BATCH = 100;
/** Davet edenin ödül sınırının penceresi. */
const LIMIT_DAYS = 30;

const randomCode = () =>
  Array.from(
    { length: INVITE_CODE_LENGTH },
    () => INVITE_ALPHABET[randomInt(INVITE_ALPHABET.length)],
  ).join('');

export interface InviteSweepResult {
  readonly invitesRewarded: number;
  readonly invitesRejected: number;
}

interface DueInvite {
  readonly inviteeId: string;
  readonly inviterId: string;
  readonly phoneHash: string;
  readonly inviterActive: boolean;
}

/**
 * Arkadaşını davet et (rakip 2, ADR-0120). Ödül para değil, kişiye özel Argus kuponudur; davet
 * edilenin ilk siparişi tamamlanıp iade süresi geçince iki tarafa verilir.
 */
@Injectable()
export class InvitesService {
  private readonly logger = new Logger(InvitesService.name);

  constructor(
    private readonly databases: DatabaseRouter,
    private readonly notifications: NotificationsService,
  ) {}

  /** Davet sayfası: kod (ilk açılışta üretilir), koşullar ve sayılar. Arkadaşların adı yoktur. */
  async mine(auth: AuthUser) {
    const { market, userId } = auth;
    const terms = this.terms(market);
    if (!terms) return { enabled: false as const };
    const db = this.databases.db(market);
    const [code, groups, rewards] = await Promise.all([
      this.codeOf(market, userId),
      db.invite.groupBy({ by: ['status'], where: { inviterId: userId }, _count: true }),
      db.invite.count({ where: { inviterId: userId, inviterCouponId: { not: null } } }),
    ]);
    const count = (status: string) => groups.find((g) => g.status === status)?._count ?? 0;
    return {
      enabled: true as const,
      code,
      ...terms,
      joined: groups.reduce((sum, group) => sum + group._count, 0),
      waiting: count('PENDING'),
      rewards,
    };
  }

  /** Davet bağlantısının açtığı sayfa: davet edenin görünen adı ve ödül. */
  async preview(market: Market, rawCode: string) {
    const code = normalizeInviteCode(rawCode);
    const terms = this.terms(market);
    const inviter =
      code && terms
        ? await this.databases.db(market).user.findUnique({
            where: { inviteCode: code },
            select: { status: true, profile: { select: { displayName: true } } },
          })
        : null;
    if (!terms || inviter?.status !== 'ACTIVE' || !inviter.profile) {
      throw new AppException('payment.errors.inviteNotFound', HttpStatus.NOT_FOUND);
    }
    return { code: code!, inviter: inviter.profile.displayName, ...terms };
  }

  /**
   * Süresi gelen davetleri sonuçlandırır. Her davet kendi işleminde koşullu kapanır: iş iki kez
   * çalışsa da ödül bir kez verilir.
   */
  async sweep(market: Market, now = new Date()): Promise<InviteSweepResult> {
    if (!this.terms(market)) return { invitesRewarded: 0, invitesRejected: 0 };
    let invitesRewarded = 0;
    let invitesRejected = 0;
    for (const invite of await this.due(market, now)) {
      try {
        const reason = await this.fraudOf(market, invite);
        if (reason) {
          const { count } = await this.databases.db(market).invite.updateMany({
            where: { inviteeId: invite.inviteeId, status: 'PENDING' },
            data: { status: 'REJECTED', reason, decidedAt: now },
          });
          invitesRejected += count;
        } else if (await this.reward(market, invite, now)) invitesRewarded++;
      } catch (error) {
        // Bir davetteki hata diğerlerini durdurmaz; sonraki taramada yeniden denenir.
        this.logger.error(`Davet ödülü verilemedi (${market}): ${String(error)}`);
      }
    }
    return { invitesRewarded, invitesRejected };
  }

  /** Panelden kapatılan özellikte null. */
  private terms(market: Market) {
    const { invites, coupons, currency } = getMarketConfig(market);
    if (!invites.enabled || !coupons.enabled) return null;
    return {
      reward: { amountMinor: invites.rewardMinor, currency },
      minBasket: { amountMinor: invites.minBasketMinor, currency },
      validDays: invites.validDays,
      delayDays: invites.delayDays,
      monthlyLimit: invites.monthlyLimit,
    };
  }

  private async codeOf(market: Market, userId: string): Promise<string> {
    const db = this.databases.db(market);
    const read = async () =>
      (await db.user.findUniqueOrThrow({ where: { id: userId }, select: { inviteCode: true } }))
        .inviteCode;
    const existing = await read();
    if (existing) return existing;
    // İki istek yarışırsa ilk yazan kazanır; ikisi de aynı kodu görür.
    await db.user.updateMany({
      where: { id: userId, inviteCode: null },
      data: { inviteCode: randomCode() },
    });
    return (await read())!;
  }

  /**
   * Davet edilenin tamamlanmış ve iade süresi geçmiş bir siparişi olan davetler. Davet edenden
   * alınan ürün ve kapora sayılmaz.
   */
  private due(market: Market, now: Date): Promise<DueInvite[]> {
    const { delayDays } = getMarketConfig(market).invites;
    const completedBefore = new Date(now.getTime() - delayDays * DAY);
    return this.databases.db(market).$queryRaw<DueInvite[]>`
      SELECT i."inviteeId", i."inviterId", u."phoneHash", r."status" = 'ACTIVE' AS "inviterActive"
      FROM "Invite" i
      JOIN "User" u ON u."id" = i."inviteeId"
      JOIN "User" r ON r."id" = i."inviterId"
      WHERE i."status" = 'PENDING'
        AND u."status" = 'ACTIVE'
        AND u."phoneHash" IS NOT NULL
        AND EXISTS (
          SELECT 1 FROM "Order" o
          WHERE o."buyerId" = i."inviteeId"
            AND o."sellerId" <> i."inviterId"
            AND o."status" = 'COMPLETED'
            AND o."fulfillment" <> 'DEPOSIT'
            AND o."completedAt" <= ${completedBefore}
        )
      ORDER BY i."createdAt"
      LIMIT ${BATCH}`;
  }

  /** İki hesap aynı kişinin mi: ortak cihaz, ortak IBAN ya da daha önce ödül almış telefon. */
  private async fraudOf(market: Market, invite: DueInvite): Promise<string | null> {
    const db = this.databases.db(market);
    const [devices, ibans] = await Promise.all([
      db.session.findMany({
        where: { userId: invite.inviterId, deviceHash: { not: null } },
        distinct: ['deviceHash'],
        select: { deviceHash: true },
      }),
      db.bankAccount.findMany({
        where: { userId: invite.inviterId },
        select: { ibanHash: true },
      }),
    ]);
    const [device, iban, phone] = await Promise.all([
      db.session.count({
        where: {
          userId: invite.inviteeId,
          deviceHash: { in: devices.map((session) => session.deviceHash!) },
        },
      }),
      db.bankAccount.count({
        where: { userId: invite.inviteeId, ibanHash: { in: ibans.map((row) => row.ibanHash) } },
      }),
      db.invite.count({ where: { inviteePhoneHash: invite.phoneHash } }),
    ]);
    if (device > 0) return 'SAME_DEVICE';
    if (iban > 0) return 'SAME_IBAN';
    return phone > 0 ? 'SAME_PHONE' : null;
  }

  private async reward(market: Market, invite: DueInvite, now: Date): Promise<boolean> {
    const { monthlyLimit } = getMarketConfig(market).invites;
    const given = await this.databases.db(market).$transaction(async (tx) => {
      const claimed = await tx.invite.updateMany({
        where: { inviteeId: invite.inviteeId, status: 'PENDING' },
        data: { status: 'REWARDED', decidedAt: now, inviteePhoneHash: invite.phoneHash },
      });
      if (claimed.count === 0) return null;
      const recent = await tx.invite.count({
        where: {
          inviterId: invite.inviterId,
          inviterCouponId: { not: null },
          decidedAt: { gt: new Date(now.getTime() - LIMIT_DAYS * DAY) },
        },
      });
      const inviteeCouponId = await this.coupon(tx, market, invite.inviteeId, now);
      const inviterCouponId =
        invite.inviterActive && recent < monthlyLimit
          ? await this.coupon(tx, market, invite.inviterId, now)
          : null;
      await tx.invite.update({
        where: { inviteeId: invite.inviteeId },
        data: { inviteeCouponId, inviterCouponId },
      });
      return inviterCouponId ? [invite.inviteeId, invite.inviterId] : [invite.inviteeId];
    });
    if (!given) return false;
    const { reward, validDays } = this.terms(market)!;
    for (const userId of given) {
      await this.notifications.notifySafely(
        { market, userId },
        { type: 'inviteReward', data: { amount: reward, days: validDays }, now },
      );
    }
    return true;
  }

  private async coupon(
    tx: Prisma.TransactionClient,
    market: Market,
    ownerId: string,
    now: Date,
  ): Promise<string> {
    const { invites, currency } = getMarketConfig(market);
    const { id } = await tx.coupon.create({
      data: {
        code: `${PLATFORM_CODE_PREFIX}${randomCode()}`,
        source: 'PLATFORM',
        ownerId,
        kind: 'FIXED',
        amountMinor: BigInt(invites.rewardMinor),
        minBasketMinor: BigInt(invites.minBasketMinor),
        currency,
        startsAt: now,
        endsAt: new Date(now.getTime() + invites.validDays * DAY),
        listed: false,
      },
      select: { id: true },
    });
    return id;
  }
}
