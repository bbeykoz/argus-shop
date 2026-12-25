import { getMarketConfig, localizedUrl } from '@argus/config';
import { encodeId, decodeId, type Currency, type Locale, type Market } from '@argus/types';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import { ENV, perMarket, type Env } from '../config/env.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import {
  Prisma,
  type PromotionMethod,
  type PromotionPurchaseStatus,
  type StorePurchase,
  type StoreSubscription,
} from '../generated/prisma/client.js';
import { DatabaseRouter, type Database } from '../infra/database-router.js';
import { isPeriod, periodRange } from '../invoices/invoice-period.js';
import { account, ledger } from '../ledger/ledger.js';
import { QUOTA_STATUSES } from '../listings/listing-quota.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { idempotent, requestHash } from '../orders/idempotency.js';
import { PaymentProviders } from '../payments/payment.provider.js';
import { reserveWalletBalance } from '../payments/wallet.js';
import { addDays, daysLeft, findPlan, isActive, periodPrice, quotaLimit } from './store-plan.js';
import { fulfillStorePurchase } from './store-settlement.js';
import { creditSources, remainingCredits } from './store-credit.js';

const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{8,120}$/;
const RECENT_PURCHASES = 10;
export const STORE_PAGE_SIZE = 20;

export interface StorePurchaseInput {
  readonly plan: string;
  readonly months: number;
  readonly method: PromotionMethod;
  /** Satıcının ekranda gördüğü fiyat. */
  readonly expectedPriceMinor: number;
}

export interface RenewalRun {
  readonly reminded: number;
  readonly renewed: number;
  readonly failed: number;
  readonly expired: number;
}

type Tx = Prisma.TransactionClient;

const money = (amountMinor: bigint | number, currency: string) => ({
  amountMinor: Number(amountMinor),
  currency: currency as Currency,
});
const subscriptionNotFound = () => new AppException('common.errors.notFound', HttpStatus.NOT_FOUND);
const planUnavailable = () =>
  new AppException('profile.errors.storePlanUnavailable', HttpStatus.UNPROCESSABLE_ENTITY);

/**
 * Mağaza abonelikleri (Faz 8f, ADR-0057): peşin dönem (kart veya cüzdan), isteğe bağlı cüzdandan
 * otomatik yenileme, bitiş hatırlatması, görevli uzatma ve iptali. İade yoktur.
 */
@Injectable()
export class StoreSubscriptionsService {
  private readonly logger = new Logger(StoreSubscriptionsService.name);

  constructor(
    private readonly databases: DatabaseRouter,
    private readonly providers: PaymentProviders,
    private readonly pii: PiiCrypto,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Satıcının planları, abonelikleri, cüzdanı, son alımları ve kota kullanımı. */
  async overview(auth: AuthUser, now = new Date()) {
    const market = auth.market;
    const db = this.databases.db(market);
    const config = getMarketConfig(market);
    const [subscriptions, purchases, balance] = await Promise.all([
      db.storeSubscription.findMany({ where: { userId: auth.userId }, orderBy: { plan: 'asc' } }),
      db.storePurchase.findMany({
        where: { userId: auth.userId },
        orderBy: { createdAt: 'desc' },
        take: RECENT_PURCHASES,
      }),
      ledger.balance(db, account.sellerAvailable(auth.userId)),
    ]);
    const active = subscriptions.filter((s) => isActive(s, now)).map((s) => s.plan);
    // Aylık doping kredisi (ADR-0058): planın tüm kategorilerinde aynı kredi.
    const sources = subscriptions.flatMap((s) => {
      const root = findPlan(config.stores, s.plan)?.categories[0];
      return root ? creditSources(config.stores, [s], root, now) : [];
    });
    const credits = await remainingCredits(db, auth.userId, sources);
    return {
      plans: config.stores.plans
        .filter((plan) => plan.onSale)
        .map((plan) => ({
          code: plan.code,
          categories: plan.categories,
          quotas: plan.quotas,
          monthlyCredit: money(plan.monthlyCreditMinor, config.currency),
          seats: plan.seats,
          periods: plan.periods.map((p) => ({
            months: p.months,
            price: money(p.priceMinor, config.currency),
          })),
        })),
      subscriptions: subscriptions.map((s) => this.subscriptionView(market, s, now)),
      quotas: await this.usage(db, market, auth.userId, active),
      credits: credits.map(({ source, remaining }) => ({
        plan: source.plan,
        amount: money(source.amountMinor, config.currency),
        available: money(remaining, config.currency),
        renewsAt: source.end.toISOString(),
      })),
      wallet: money(balance > 0n ? balance : 0n, config.currency),
      vatRateBps: config.finance.vatRateBps,
      purchases: purchases.map((p) => this.purchaseView(market, p)),
    };
  }

  /**
   * Peşin abonelik alımı (`Idempotency-Key` zorunlu). Vitrin açılmış olmalı (onaylı kurumsal
   * satıcı). Etkin abonelik bitişinden uzar.
   */
  async purchase(
    auth: AuthUser,
    key: string | undefined,
    input: StorePurchaseInput,
    context: { readonly locale: Locale; readonly ip: string },
    now = new Date(),
  ) {
    if (!key || !IDEMPOTENCY_KEY.test(key)) {
      throw new AppException('payment.errors.idempotencyKeyRequired', HttpStatus.BAD_REQUEST);
    }
    const market = auth.market;
    const db = this.databases.db(market);
    return idempotent(db, `store:${auth.userId}`, key, requestHash(input), async () => {
      const [store, business] = await Promise.all([
        db.store.findUnique({ where: { userId: auth.userId } }),
        db.businessProfile.findUnique({ where: { userId: auth.userId }, select: { status: true } }),
      ]);
      if (!store) throw new AppException('profile.errors.storeRequired', HttpStatus.CONFLICT);
      if (business?.status !== 'APPROVED') {
        throw new AppException('profile.errors.storeBusinessRequired', HttpStatus.FORBIDDEN);
      }
      const config = getMarketConfig(market);
      const plan = findPlan(config.stores, input.plan);
      const price = plan && periodPrice(plan, input.months);
      if (!plan?.onSale || price === undefined) throw planUnavailable();
      // Fiyat panelden değişmiş olabilir: satıcı ekranda gördüğünden farklı tutar ödemez.
      if (price !== input.expectedPriceMinor) {
        throw new AppException('profile.errors.storePlanPriceChanged', HttpStatus.CONFLICT);
      }
      const data = {
        userId: auth.userId,
        plan: input.plan,
        months: input.months,
        method: input.method,
        amountMinor: BigInt(price),
        currency: config.currency,
      };

      if (input.method === 'WALLET') {
        const row = await db.$transaction(async (tx) => {
          await reserveWalletBalance(tx, auth.userId, data.amountMinor, now);
          const created = await tx.storePurchase.create({ data });
          await fulfillStorePurchase(tx, created, now);
          return tx.storePurchase.findUniqueOrThrow({ where: { id: created.id } });
        });
        return { purchase: this.purchaseView(market, row), redirectUrl: null };
      }

      const provider = this.providers.for(market);
      const row = await db.storePurchase.create({ data: { ...data, provider: provider.name } });
      const user = await db.user.findUniqueOrThrow({
        where: { id: auth.userId },
        select: { emailEnc: true },
      });
      const session = await provider.chargeDirect({
        market,
        reference: row.id,
        amount: money(price, config.currency),
        description: store.name,
        buyer: {
          userId: auth.userId,
          email: this.pii.decrypt(market, user.emailEnc),
          ip: context.ip,
        },
        locale: context.locale,
        returnUrl: localizedUrl(
          perMarket(this.env, 'APP_BASE_URL', market),
          context.locale,
          'accountStore',
        ),
      });
      const updated = await db.storePurchase.update({
        where: { id: row.id },
        data: { sessionRef: session.sessionRef },
      });
      return { purchase: this.purchaseView(market, updated), redirectUrl: session.redirectUrl };
    });
  }

  /** Otomatik yenileme tercihi; yalnızca etkin abonelikte değiştirilebilir. */
  async setAutoRenew(auth: AuthUser, plan: string, autoRenew: boolean, now = new Date()) {
    const db = this.databases.db(auth.market);
    const { count } = await db.storeSubscription.updateMany({
      where: { userId: auth.userId, plan, cancelledAt: null, endsAt: { gt: now } },
      data: {
        autoRenew,
        // Yeniden açılan tercih yeni bir deneme hakkı verir.
        renewalFailedAt: null,
      },
    });
    if (count === 0) throw subscriptionNotFound();
    const row = await db.storeSubscription.findUniqueOrThrow({
      where: { userId_plan: { userId: auth.userId, plan } },
    });
    return this.subscriptionView(auth.market, row, now);
  }

  // --- Zamanlanmış iş ----------------------------------------------------------------------

  /**
   * Saatlik iş: bitişe `reminderDays` kala hatırlatma; otomatik yenilemesi açık abonelikte
   * bitişe `renewLeadDays` kala cüzdandan yenileme (bakiye yetmezse bir kez bildirim, bitişe kadar
   * her turda yeniden denenir); biten abonelik için bir kez bildirim. Tekrar çalıştırılabilir.
   */
  async runRenewals(market: Market, now = new Date()): Promise<RenewalRun> {
    const db = this.databases.db(market);
    const { stores, currency } = getMarketConfig(market);
    let [reminded, renewed, failed, expired] = [0, 0, 0, 0];

    const renewals = await db.storeSubscription.findMany({
      where: {
        autoRenew: true,
        cancelledAt: null,
        endsAt: { gt: now, lte: addDays(now, stores.renewLeadDays) },
      },
    });
    for (const subscription of renewals) {
      try {
        const result = await this.renew(market, subscription, now);
        if (result === 'renewed') renewed += 1;
        if (result === 'failed') failed += 1;
      } catch (error) {
        this.logger.error(`Abonelik yenilenemedi (${subscription.id}): ${String(error)}`);
      }
    }

    const reminders = await db.storeSubscription.findMany({
      where: {
        cancelledAt: null,
        reminderSentAt: null,
        endsAt: { gt: now, lte: addDays(now, stores.reminderDays) },
      },
    });
    for (const subscription of reminders) {
      const { count } = await db.storeSubscription.updateMany({
        where: { id: subscription.id, reminderSentAt: null, endsAt: subscription.endsAt },
        data: { reminderSentAt: now },
      });
      if (count === 0) continue;
      const price = this.renewalPrice(market, subscription);
      await this.notifications.notifySafely(
        { market, userId: subscription.userId },
        {
          type: 'storeExpiring',
          data: {
            plan: subscription.plan,
            days: daysLeft(subscription.endsAt, now),
            renew: subscription.autoRenew && price !== undefined ? 'auto' : 'manual',
            ...(price !== undefined ? { amount: money(price, currency) } : {}),
          },
        },
      );
      reminded += 1;
    }

    const ended = await db.storeSubscription.findMany({
      where: { expiredNotifiedAt: null, endsAt: { lte: now } },
    });
    for (const subscription of ended) {
      const { count } = await db.storeSubscription.updateMany({
        where: { id: subscription.id, expiredNotifiedAt: null, endsAt: { lte: now } },
        data: { expiredNotifiedAt: now },
      });
      if (count === 0) continue;
      await this.notifications.notifySafely(
        { market, userId: subscription.userId },
        { type: 'storeExpired', data: { plan: subscription.plan } },
      );
      expired += 1;
    }
    return { reminded, renewed, failed, expired };
  }

  private async renew(
    market: Market,
    subscription: StoreSubscription,
    now: Date,
  ): Promise<'renewed' | 'failed' | 'skipped'> {
    const db = this.databases.db(market);
    const { stores, currency } = getMarketConfig(market);
    const price = this.renewalPrice(market, subscription);
    let purchase: StorePurchase | null = null;
    let failure: string | null = price === undefined ? 'planUnavailable' : null;
    if (price !== undefined) {
      try {
        purchase = await db.$transaction(async (tx) => {
          // Aynı aboneliği iki iş aynı anda yenileyemez; kilitten sonra durum yeniden okunur.
          const current = await this.lock(tx, subscription.id);
          if (
            !current?.autoRenew ||
            !isActive(current, now) ||
            current.endsAt > addDays(now, stores.renewLeadDays)
          ) {
            return null;
          }
          await reserveWalletBalance(tx, current.userId, BigInt(price), now);
          const created = await tx.storePurchase.create({
            data: {
              userId: current.userId,
              plan: current.plan,
              months: current.renewMonths,
              method: 'WALLET',
              renewal: true,
              amountMinor: BigInt(price),
              currency,
            },
          });
          await fulfillStorePurchase(tx, created, now);
          return created;
        });
        if (!purchase) return 'skipped';
      } catch (error) {
        if (!(error instanceof AppException)) throw error;
        failure = 'insufficientBalance';
      }
    }

    if (purchase) {
      await this.notifications.notifySafely(
        { market, userId: subscription.userId },
        {
          type: 'storeRenewed',
          data: {
            plan: subscription.plan,
            months: purchase.months,
            amount: money(purchase.amountMinor, purchase.currency),
          },
        },
      );
      return 'renewed';
    }
    // Bildirim dönem başına bir kez; deneme bitişe kadar sürer.
    const { count } = await db.storeSubscription.updateMany({
      where: { id: subscription.id, renewalFailedAt: null },
      data: { renewalFailedAt: now },
    });
    if (count > 0) {
      await this.notifications.notifySafely(
        { market, userId: subscription.userId },
        {
          type: 'storeRenewalFailed',
          data: {
            plan: subscription.plan,
            reason: failure ?? 'insufficientBalance',
            days: daysLeft(subscription.endsAt, now),
            ...(price !== undefined ? { amount: money(price, currency) } : {}),
          },
        },
      );
    }
    return 'failed';
  }

  // --- Finans ekranı -----------------------------------------------------------------------

  /** Abonelikler (`page` sıfırdan): etkinler bitişe göre, bitenler en son bitene göre. */
  async list(
    market: Market,
    filter: { readonly state: 'active' | 'ended'; readonly page: number },
    now = new Date(),
  ) {
    const db = this.databases.db(market);
    const where: Prisma.StoreSubscriptionWhereInput =
      filter.state === 'active'
        ? { cancelledAt: null, endsAt: { gt: now } }
        : { OR: [{ cancelledAt: { not: null } }, { endsAt: { lte: now } }] };
    const [rows, count] = await Promise.all([
      db.storeSubscription.findMany({
        where,
        orderBy: [{ endsAt: filter.state === 'active' ? 'asc' : 'desc' }, { id: 'asc' }],
        skip: filter.page * STORE_PAGE_SIZE,
        take: STORE_PAGE_SIZE + 1,
      }),
      db.storeSubscription.count({ where }),
    ]);
    const page = rows.slice(0, STORE_PAGE_SIZE);
    const stores = await db.store.findMany({
      where: { userId: { in: page.map((s) => s.userId) } },
      select: { userId: true, slug: true, name: true },
    });
    const byUser = new Map(stores.map((s) => [s.userId, s]));
    return {
      items: page.map((s) => ({
        ...this.subscriptionView(market, s, now),
        id: encodeId(market, s.id),
        sellerId: encodeId(market, s.userId),
        store: byUser.has(s.userId)
          ? { slug: byUser.get(s.userId)!.slug, name: byUser.get(s.userId)!.name }
          : null,
        cancelledAt: s.cancelledAt?.toISOString() ?? null,
      })),
      hasMore: rows.length > STORE_PAGE_SIZE,
      count,
    };
  }

  /** Abonelik satışları; dönem ve toplam doping ekranıyla aynı kurallarla. */
  async purchases(
    market: Market,
    filter: {
      readonly period?: string;
      readonly status?: PromotionPurchaseStatus;
      readonly page: number;
    },
  ) {
    const db = this.databases.db(market);
    const { timeZone, currency } = getMarketConfig(market);
    const status = filter.status ?? 'PAID';
    const range =
      filter.period && isPeriod(filter.period) ? periodRange(filter.period, timeZone) : null;
    const window = range ? { gte: range.from, lt: range.to } : undefined;
    const where: Prisma.StorePurchaseWhereInput = {
      status,
      ...(window ? (status === 'PAID' ? { paidAt: window } : { createdAt: window }) : {}),
    };
    const [rows, count, sum] = await Promise.all([
      db.storePurchase.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: filter.page * STORE_PAGE_SIZE,
        take: STORE_PAGE_SIZE + 1,
      }),
      db.storePurchase.count({ where }),
      db.storePurchase.aggregate({ where, _sum: { amountMinor: true } }),
    ]);
    return {
      items: rows.slice(0, STORE_PAGE_SIZE).map((p) => ({
        ...this.purchaseView(market, p),
        sellerId: encodeId(market, p.userId),
      })),
      hasMore: rows.length > STORE_PAGE_SIZE,
      count,
      sum: money(sum._sum.amountMinor ?? 0n, currency),
    };
  }

  /** Görevli uzatması (gerekçeli, denetim kaydında): bitmişse şimdiden, değilse bitişten. */
  async extend(
    market: Market,
    publicId: string,
    days: number,
    note: string,
    actor: AuthUser,
    meta: RequestMeta,
    now = new Date(),
  ) {
    const db = this.databases.db(market);
    const subscription = await this.find(market, publicId);
    const endsAt = addDays(isActive(subscription, now) ? subscription.endsAt : now, days);
    await db.$transaction(async (tx) => {
      await tx.storeSubscription.update({
        where: { id: subscription.id },
        data: {
          endsAt,
          cancelledAt: null,
          reminderSentAt: null,
          renewalFailedAt: null,
          expiredNotifiedAt: null,
        },
      });
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.storeSubscriptionExtended,
        actorId: actor.userId,
        targetId: subscription.userId,
        meta,
        metadata: { subscriptionId: subscription.id, plan: subscription.plan, days, note },
      });
    });
    return { endsAt: endsAt.toISOString() };
  }

  /** Görevli iptali (iade yok, ADR-0057): süre hemen biter, otomatik yenileme kapanır. */
  async cancel(
    market: Market,
    publicId: string,
    note: string,
    actor: AuthUser,
    meta: RequestMeta,
    now = new Date(),
  ) {
    const db = this.databases.db(market);
    const subscription = await this.find(market, publicId);
    if (!isActive(subscription, now)) {
      throw new AppException('profile.errors.storeSubscriptionNotActive', HttpStatus.CONFLICT);
    }
    await db.$transaction(async (tx) => {
      await tx.storeSubscription.update({
        where: { id: subscription.id },
        data: { endsAt: now, cancelledAt: now, autoRenew: false },
      });
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.storeSubscriptionCancelled,
        actorId: actor.userId,
        targetId: subscription.userId,
        meta,
        metadata: { subscriptionId: subscription.id, plan: subscription.plan, note },
      });
    });
    return { status: 'CANCELLED' as const };
  }

  // --- Yardımcılar -------------------------------------------------------------------------

  /** Kotalı kök kategorilerde sınır ve kullanılan (yayında, incelemede, siparişte) ilan sayısı. */
  private async usage(db: Database, market: Market, userId: string, active: readonly string[]) {
    const { stores } = getMarketConfig(market);
    const roots = Object.keys(stores.freeQuotas);
    if (roots.length === 0) return [];
    const rootRows = await db.category.findMany({
      where: { key: { in: roots }, parentId: null },
      select: { id: true, key: true },
    });
    return Promise.all(
      rootRows.map(async (root) => {
        const categories = await db.category.findMany({
          where: { path: { startsWith: `/${root.id}/` } },
          select: { id: true },
        });
        const used = await db.listing.count({
          where: {
            sellerId: userId,
            status: { in: [...QUOTA_STATUSES] },
            categoryId: { in: categories.map((c) => c.id) },
          },
        });
        return { category: root.key, limit: quotaLimit(stores, root.key, active), used };
      }),
    );
  }

  private renewalPrice(market: Market, subscription: StoreSubscription): number | undefined {
    const plan = findPlan(getMarketConfig(market).stores, subscription.plan);
    return plan && periodPrice(plan, subscription.renewMonths);
  }

  private async lock(tx: Tx, id: string): Promise<StoreSubscription | null> {
    await tx.$queryRaw(Prisma.sql`
      SELECT "id" FROM "StoreSubscription" WHERE "id" = ${id}::uuid FOR UPDATE`);
    return tx.storeSubscription.findUnique({ where: { id } });
  }

  private async find(market: Market, publicId: string): Promise<StoreSubscription> {
    const decoded = decodeId(publicId);
    if (!decoded || decoded.market !== market) throw subscriptionNotFound();
    const row = await this.databases
      .db(market)
      .storeSubscription.findUnique({ where: { id: decoded.uuid } });
    if (!row) throw subscriptionNotFound();
    return row;
  }

  private subscriptionView(market: Market, s: StoreSubscription, now: Date) {
    const price = this.renewalPrice(market, s);
    const { currency } = getMarketConfig(market);
    return {
      plan: s.plan,
      startsAt: s.startsAt.toISOString(),
      endsAt: s.endsAt.toISOString(),
      active: isActive(s, now),
      autoRenew: s.autoRenew,
      renewMonths: s.renewMonths,
      renewalPrice: price === undefined ? null : money(price, currency),
      renewalFailed: s.renewalFailedAt !== null,
    };
  }

  private purchaseView(market: Market, p: StorePurchase) {
    return {
      id: encodeId(market, p.id),
      plan: p.plan,
      months: p.months,
      method: p.method,
      status: p.status,
      renewal: p.renewal,
      amount: money(p.amountMinor, p.currency),
      createdAt: p.createdAt.toISOString(),
      paidAt: p.paidAt?.toISOString() ?? null,
    };
  }
}
