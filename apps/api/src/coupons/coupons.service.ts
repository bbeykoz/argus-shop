import {
  getMarketConfig,
  normalizeCouponCode,
  PLATFORM_CODE_PREFIX,
  type OrderQuote,
} from '@argus/config';
import type { MessageKey } from '@argus/i18n';
import type { Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import { Prisma, type Coupon, type UserStatus } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { applyCoupon, CouponError, type CouponTarget, type CouponUse } from './coupon-apply.js';
import type { CouponInput } from './coupons.schemas.js';

const DAY = 86_400_000;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** Bir listede en çok gösterilen kupon. */
const LISTED_MAX = 60;
const PER_STORE_MAX = 6;
const PAGE_SIZE = 25;
const VISIBLE_STORE: UserStatus[] = ['ACTIVE', 'RESTRICTED'];

export interface AppliedCoupon extends CouponUse {
  readonly code: string;
  readonly source: Coupon['source'];
  readonly quotes: readonly OrderQuote[];
}

interface CouponStore {
  readonly slug: string;
  readonly name: string;
}

const conflict = (key: MessageKey) => new AppException(key, HttpStatus.CONFLICT);
const invalid = (field: string, code: string) =>
  new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, {
    fields: [{ field, code }],
  });
const notFound = () => new AppException('payment.errors.couponNotFound', HttpStatus.NOT_FOUND);
const isUniqueViolation = (error: unknown) =>
  (error as { code?: unknown } | null)?.code === 'P2002';

/** Şu anda kullanılabilen kuponlar (kullanım sayısı ayrıca bakılır). */
const open = (now: Date) => ({
  disabledAt: null,
  startsAt: { lte: now },
  endsAt: { gt: now },
});

/**
 * İndirim kuponları (rakip 2, ADR-0119). Mağaza kuponunu satıcı kendi panelinden, Argus kuponunu
 * finans ekibi açar. Kullanım hakkı siparişle aynı işlemde ayrılır; sipariş ödenmez, iptal veya
 * iade olursa geri döner (`releaseCoupon`).
 */
@Injectable()
export class CouponsService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly audit: AuditService,
  ) {}

  /** Kodu satırlara uygular; geçmiyorsa `CouponError`. Hiçbir şey yazmaz. */
  async apply(
    market: Market,
    buyerId: string,
    rawCode: string,
    targets: readonly CouponTarget[],
    now = new Date(),
  ): Promise<AppliedCoupon> {
    const config = getMarketConfig(market).coupons;
    const code = normalizeCouponCode(rawCode);
    if (!config.enabled || !code) throw new CouponError('payment.errors.couponNotFound');
    const db = this.databases.db(market);
    const coupon = await db.coupon.findUnique({ where: { code } });
    // Başkasına özel kuponun varlığı da söylenmez.
    if (!coupon || (coupon.ownerId && coupon.ownerId !== buyerId)) {
      throw new CouponError('payment.errors.couponNotFound');
    }
    await this.assertUsable(db, coupon, buyerId, now);
    if (coupon.storeUserId && !(await this.stores(market, [coupon.storeUserId], now)).size) {
      throw new CouponError('payment.errors.couponExpired');
    }
    const { discountMinor, quotes } = applyCoupon(coupon, targets, config);
    return { couponId: coupon.id, code, source: coupon.source, discountMinor, quotes };
  }

  /**
   * Hakkı siparişin işleminde ayırır. Kupon satırı kilitlenir ve sınırlara yeniden bakılır: son
   * hakkı aynı anda isteyen iki alıcıdan yalnızca biri alır.
   */
  async reserve(
    tx: Prisma.TransactionClient,
    buyerId: string,
    use: CouponUse,
    now: Date,
  ): Promise<string> {
    await tx.$queryRaw`SELECT "id" FROM "Coupon" WHERE "id" = ${use.couponId}::uuid FOR UPDATE`;
    const coupon = await tx.coupon.findUniqueOrThrow({ where: { id: use.couponId } });
    await this.assertUsable(tx, coupon, buyerId, now);
    const { id } = await tx.couponRedemption.create({
      data: { couponId: coupon.id, buyerId, discountMinor: BigInt(use.discountMinor) },
    });
    return id;
  }

  private async assertUsable(
    db: Pick<Prisma.TransactionClient, 'couponRedemption'>,
    coupon: Coupon,
    buyerId: string,
    now: Date,
  ): Promise<void> {
    if (coupon.disabledAt || coupon.endsAt <= now || coupon.startsAt > now) {
      throw new CouponError('payment.errors.couponExpired');
    }
    const active = { couponId: coupon.id, status: 'ACTIVE' as const };
    const mine = await db.couponRedemption.count({ where: { ...active, buyerId } });
    if (mine >= coupon.perBuyerLimit) throw new CouponError('payment.errors.couponUsed');
    if (coupon.usageLimit === null) return;
    const used = await db.couponRedemption.count({ where: active });
    if (used >= coupon.usageLimit) throw new CouponError('payment.errors.couponSoldOut');
  }

  // --- Alıcı ---------------------------------------------------------------------------------

  /** Mağazaların herkese açık kuponları, satıcı kimliğine göre. */
  async listed(market: Market, sellerIds: readonly string[], now = new Date()) {
    const result = new Map<string, ReturnType<typeof couponView>[]>();
    if (sellerIds.length === 0 || !getMarketConfig(market).coupons.enabled) return result;
    const db = this.databases.db(market);
    const [rows, stores] = await Promise.all([
      db.coupon.findMany({
        where: {
          ...open(now),
          source: 'STORE',
          listed: true,
          storeUserId: { in: [...new Set(sellerIds)] },
        },
        orderBy: [{ endsAt: 'asc' }, { id: 'asc' }],
        take: LISTED_MAX,
      }),
      this.stores(market, sellerIds, now),
    ]);
    for (const row of await this.withStock(market, rows)) {
      const store = stores.get(row.storeUserId!);
      const list = result.get(row.storeUserId!) ?? [];
      if (!store || list.length >= PER_STORE_MAX) continue;
      result.set(row.storeUserId!, [...list, couponView(row, store)]);
    }
    return result;
  }

  /** Argus'un herkese açık kuponları (bülten, rakip 3a). */
  async platform(market: Market, limit: number, now = new Date()) {
    if (!getMarketConfig(market).coupons.enabled) return [];
    const rows = await this.databases.db(market).coupon.findMany({
      where: { ...open(now), source: 'PLATFORM', ownerId: null, listed: true },
      orderBy: [{ endsAt: 'asc' }, { id: 'asc' }],
      take: LISTED_MAX,
    });
    return (await this.withStock(market, rows)).slice(0, limit).map((row) => couponView(row, null));
  }

  /** Mağaza sayfasının ve ürününün kuponları; bilinmeyen mağazada boş. */
  async ofSlug(market: Market, slug: string, now = new Date()) {
    const store = await this.databases
      .db(market)
      .store.findUnique({ where: { slug }, select: { userId: true } });
    if (!store) return { items: [] };
    return { items: (await this.listed(market, [store.userId], now)).get(store.userId) ?? [] };
  }

  /** Kuponlarım: kişiye özel, Argus'un herkese açık ve takip edilen mağazaların kuponları. */
  async mine(auth: AuthUser, now = new Date()) {
    const market = auth.market;
    if (!getMarketConfig(market).coupons.enabled) return { items: [] };
    const db = this.databases.db(market);
    const follows = await db.storeFollow.findMany({
      where: { userId: auth.userId },
      orderBy: { createdAt: 'desc' },
      select: { storeUserId: true },
      take: LISTED_MAX,
    });
    const rows = await db.coupon.findMany({
      where: {
        ...open(now),
        OR: [
          { ownerId: auth.userId },
          { source: 'PLATFORM', ownerId: null, listed: true },
          { listed: true, storeUserId: { in: follows.map((f) => f.storeUserId) } },
        ],
      },
      orderBy: [{ endsAt: 'asc' }, { id: 'asc' }],
      take: LISTED_MAX,
      include: {
        redemptions: { where: { buyerId: auth.userId, status: 'ACTIVE' }, select: { id: true } },
      },
    });
    const unused = rows.filter((row) => row.redemptions.length < row.perBuyerLimit);
    const [left, stores] = await Promise.all([
      this.withStock(market, unused),
      this.stores(
        market,
        unused.flatMap((row) => row.storeUserId ?? []),
        now,
      ),
    ]);
    return {
      items: left
        .filter((row) => !row.storeUserId || stores.has(row.storeUserId))
        // Kişiye özel olan en üstte.
        .sort((a, b) => Number(b.ownerId !== null) - Number(a.ownerId !== null))
        .map((row) => couponView(row, row.storeUserId ? stores.get(row.storeUserId)! : null)),
    };
  }

  /** Kullanım sınırı dolan kuponları eler (tek sorgu). */
  private async withStock<T extends Coupon>(market: Market, rows: readonly T[]): Promise<T[]> {
    const limited = rows.filter((row) => row.usageLimit !== null).map((row) => row.id);
    if (limited.length === 0) return [...rows];
    const used = await this.usage(market, limited);
    return rows.filter(
      (row) => row.usageLimit === null || (used.get(row.id)?.count ?? 0) < row.usageLimit,
    );
  }

  private async usage(market: Market, couponIds: readonly string[]) {
    if (couponIds.length === 0) return new Map<string, { count: number; discountMinor: number }>();
    const rows = await this.databases.db(market).couponRedemption.groupBy({
      by: ['couponId'],
      where: { couponId: { in: [...couponIds] }, status: 'ACTIVE' },
      _count: { _all: true },
      _sum: { discountMinor: true },
    });
    return new Map(
      rows.map((row) => [
        row.couponId,
        { count: row._count._all, discountMinor: Number(row._sum.discountMinor ?? 0n) },
      ]),
    );
  }

  /** Etkin abonelikli, görünür mağazalar. */
  private async stores(
    market: Market,
    userIds: readonly string[],
    now: Date,
  ): Promise<ReadonlyMap<string, CouponStore>> {
    if (userIds.length === 0) return new Map();
    const rows = await this.databases.db(market).store.findMany({
      where: {
        userId: { in: [...new Set(userIds)] },
        user: {
          status: { in: VISIBLE_STORE },
          storeSubscriptions: { some: { cancelledAt: null, endsAt: { gt: now } } },
        },
      },
      select: { userId: true, slug: true, name: true },
    });
    return new Map(rows.map(({ userId, slug, name }) => [userId, { slug, name }]));
  }

  // --- Mağaza paneli -------------------------------------------------------------------------

  async ofStore(auth: AuthUser, now = new Date()) {
    const config = getMarketConfig(auth.market).coupons;
    const rows = await this.databases.db(auth.market).coupon.findMany({
      where: { storeUserId: auth.userId },
      orderBy: { id: 'desc' },
      take: LISTED_MAX,
    });
    return {
      enabled: config.enabled,
      limits: {
        maxActive: config.maxActivePerStore,
        maxShareBps: config.maxStoreShareBps,
        maxDays: config.maxDays,
      },
      items: await this.manageViews(auth.market, rows, now),
    };
  }

  async createForStore(auth: AuthUser, input: CouponInput, meta: RequestMeta, now = new Date()) {
    const market = auth.market;
    const config = getMarketConfig(market).coupons;
    if (!config.enabled) throw conflict('payment.errors.couponsDisabled');
    if (!(await this.stores(market, [auth.userId], now)).size) {
      throw conflict('payment.errors.couponStoreInactive');
    }
    const code = this.codeOf(input);
    // Argus kuponu gibi görünen mağaza kodu alıcıyı yanıltır.
    if (code.startsWith(PLATFORM_CODE_PREFIX)) throw invalid('code', 'reserved');
    if (input.days > config.maxDays) throw invalid('days', 'too_big');
    if (input.kind === 'PERCENT' && input.percentBps > config.maxStoreShareBps) {
      throw invalid('percentBps', 'too_big');
    }
    // Yazan tutar her zaman düşsün: alt sınır, indirimin üst payını karşılamalı.
    if (
      input.kind === 'FIXED' &&
      input.amountMinor * 10_000 > input.minBasketMinor * config.maxStoreShareBps
    ) {
      throw invalid('minBasketMinor', 'too_small');
    }
    const row = await this.create(market, auth, meta, now, code, input, async (tx) => {
      await tx.$queryRaw`SELECT "userId" FROM "Store" WHERE "userId" = ${auth.userId}::uuid FOR UPDATE`;
      const active = await tx.coupon.count({
        where: { storeUserId: auth.userId, disabledAt: null, endsAt: { gt: now } },
      });
      if (active >= config.maxActivePerStore) {
        throw new AppException('payment.errors.couponLimit', HttpStatus.CONFLICT, {
          values: { max: config.maxActivePerStore },
        });
      }
    });
    return (await this.manageViews(market, [row], now))[0]!;
  }

  async disableForStore(auth: AuthUser, id: string, meta: RequestMeta, now = new Date()) {
    return this.disable(auth.market, { id, storeUserId: auth.userId }, auth, meta, now);
  }

  // --- Finans ekibi --------------------------------------------------------------------------

  async adminList(
    market: Market,
    filter: { source?: Coupon['source'] | undefined; page: number },
    now = new Date(),
  ) {
    const rows = await this.databases.db(market).coupon.findMany({
      where: { ownerId: null, ...(filter.source ? { source: filter.source } : {}) },
      orderBy: { id: 'desc' },
      skip: filter.page * PAGE_SIZE,
      take: PAGE_SIZE + 1,
    });
    const page = rows.slice(0, PAGE_SIZE);
    return {
      currency: getMarketConfig(market).currency,
      maxDays: getMarketConfig(market).coupons.maxDays,
      items: await this.manageViews(market, page, now),
      hasMore: rows.length > PAGE_SIZE,
    };
  }

  /** Argus kuponu: indirim siparişin komisyonuyla sınırlıdır (hesapta), kod önekle başlar. */
  async createForPlatform(
    market: Market,
    staff: AuthUser,
    input: CouponInput,
    meta: RequestMeta,
    now = new Date(),
  ) {
    const config = getMarketConfig(market).coupons;
    if (!config.enabled) throw conflict('payment.errors.couponsDisabled');
    const code = this.codeOf(input);
    if (!code.startsWith(PLATFORM_CODE_PREFIX)) throw invalid('code', 'prefix');
    if (input.days > config.maxDays) throw invalid('days', 'too_big');
    const row = await this.create(market, staff, meta, now, code, input);
    return (await this.manageViews(market, [row], now))[0]!;
  }

  async disableForPlatform(
    market: Market,
    staff: AuthUser,
    id: string,
    meta: RequestMeta,
    now = new Date(),
  ) {
    return this.disable(market, { id }, staff, meta, now);
  }

  private codeOf(input: CouponInput): string {
    const code = normalizeCouponCode(input.code);
    if (!code) throw invalid('code', 'invalid_value');
    return code;
  }

  /** `guard` yalnızca mağazada verilir ve mağaza kuponu olduğunu da belirler. */
  private async create(
    market: Market,
    auth: AuthUser,
    meta: RequestMeta,
    now: Date,
    code: string,
    input: CouponInput,
    guard?: (tx: Prisma.TransactionClient) => Promise<void>,
  ): Promise<Coupon> {
    const source = guard ? 'STORE' : 'PLATFORM';
    try {
      return await this.databases.db(market).$transaction(async (tx) => {
        await guard?.(tx);
        const coupon = await tx.coupon.create({
          data: {
            code,
            source,
            storeUserId: guard ? auth.userId : null,
            kind: input.kind,
            amountMinor: input.kind === 'FIXED' ? BigInt(input.amountMinor) : null,
            percentBps: input.kind === 'PERCENT' ? input.percentBps : null,
            maxDiscountMinor:
              input.kind === 'PERCENT' && input.maxDiscountMinor
                ? BigInt(input.maxDiscountMinor)
                : null,
            minBasketMinor: BigInt(input.minBasketMinor),
            currency: getMarketConfig(market).currency,
            startsAt: now,
            endsAt: new Date(now.getTime() + input.days * DAY),
            usageLimit: input.usageLimit ?? null,
            listed: input.listed,
            createdById: auth.userId,
            createdByMarket: auth.market,
          },
        });
        await this.audit.record(tx, market, {
          action: AUDIT_ACTIONS.couponCreated,
          actorId: auth.userId,
          targetId: coupon.id,
          meta,
          metadata: { code, source, actorMarket: auth.market },
        });
        return coupon;
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw conflict('payment.errors.couponCodeTaken');
      throw error;
    }
  }

  /** Kapatılan kupon yeni siparişte geçmez; açılmış siparişler etkilenmez. */
  private async disable(
    market: Market,
    where: { readonly id: string; readonly storeUserId?: string },
    auth: AuthUser,
    meta: RequestMeta,
    now: Date,
  ) {
    if (!UUID.test(where.id)) throw notFound();
    const db = this.databases.db(market);
    const row = await db.$transaction(async (tx) => {
      const coupon = await tx.coupon.findFirst({ where: { ...where, ownerId: null } });
      if (!coupon) throw notFound();
      if (coupon.disabledAt) return coupon;
      const updated = await tx.coupon.update({
        where: { id: coupon.id },
        data: { disabledAt: now },
      });
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.couponDisabled,
        actorId: auth.userId,
        targetId: coupon.id,
        meta,
        metadata: { code: coupon.code, source: coupon.source, actorMarket: auth.market },
      });
      return updated;
    });
    return (await this.manageViews(market, [row], now))[0]!;
  }

  private async manageViews(market: Market, rows: readonly Coupon[], now: Date) {
    const ids = rows.flatMap((row) => row.storeUserId ?? []);
    const [usage, stores] = await Promise.all([
      this.usage(
        market,
        rows.map((row) => row.id),
      ),
      ids.length === 0
        ? []
        : this.databases.db(market).store.findMany({
            where: { userId: { in: [...new Set(ids)] } },
            select: { userId: true, slug: true, name: true },
          }),
    ]);
    const byId = new Map(stores.map(({ userId, slug, name }) => [userId, { slug, name }]));
    return rows.map((row) => {
      const used = usage.get(row.id);
      return {
        id: row.id,
        ...couponView(row, row.storeUserId ? (byId.get(row.storeUserId) ?? null) : null),
        listed: row.listed,
        usageLimit: row.usageLimit,
        used: used?.count ?? 0,
        given: { amountMinor: used?.discountMinor ?? 0, currency: row.currency },
        state: stateOf(row, used?.count ?? 0, now),
        createdAt: row.createdAt.toISOString(),
      };
    });
  }
}

export type CouponState = 'ACTIVE' | 'ENDED' | 'SOLD_OUT' | 'DISABLED';

const stateOf = (row: Coupon, used: number, now: Date): CouponState => {
  if (row.disabledAt) return 'DISABLED';
  if (row.endsAt <= now) return 'ENDED';
  return row.usageLimit !== null && used >= row.usageLimit ? 'SOLD_OUT' : 'ACTIVE';
};

/** Alıcıya gösterilen kupon. Argus kuponunda tutar üst sınırdır (komisyonla sınırlı). */
export function couponView(row: Coupon, store: CouponStore | null) {
  const amount = (minor: bigint | null) =>
    minor === null ? null : { amountMinor: Number(minor), currency: row.currency };
  return {
    code: row.code,
    source: row.source,
    kind: row.kind,
    amount: amount(row.amountMinor),
    percentBps: row.percentBps,
    maxDiscount: amount(row.maxDiscountMinor),
    minBasket: amount(row.minBasketMinor)!,
    endsAt: row.endsAt.toISOString(),
    personal: row.ownerId !== null,
    store,
  };
}
