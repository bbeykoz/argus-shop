import { getMarketConfig, localizedUrl, PROMOTION_KINDS, type PromotionKind } from '@argus/config';
import type { MessageKey } from '@argus/i18n';
import { encodeId, type Locale, type Market } from '@argus/types';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import { ENV, perMarket, type Env } from '../config/env.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type {
  Prisma,
  PromotionMethod,
  PromotionPurchase,
  PromotionPurchaseStatus,
} from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { isPeriod, periodRange } from '../invoices/invoice-period.js';
import { account, ledger } from '../ledger/ledger.js';
import { idempotent, requestHash } from '../orders/idempotency.js';
import { PaymentProviders } from '../payments/payment.provider.js';
import { reserveWalletBalance } from '../payments/wallet.js';
import {
  latestEnds,
  priceItems,
  PromotionPlanError,
  scheduleItems,
  totalOf,
} from './promotion-plan.js';
import { fulfillPurchase, storedItems } from './promotion-settlement.js';
import { rootCategory } from '../listings/listing-quota.js';
import {
  creditInsufficient,
  creditSources,
  remainingCredits,
  spendCredit,
  type CreditSource,
} from '../stores/store-credit.js';

const UUID = /^[0-9a-f-]{36}$/;
const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{8,120}$/;
/** İlanın öne çıkarma ekranında gösterilen son alımlar. */
const RECENT_PURCHASES = 10;
export const PROMOTION_PAGE_SIZE = 20;

export interface PurchaseInput {
  readonly items: readonly { readonly kind: PromotionKind; readonly days: number }[];
  readonly method: PromotionMethod;
}

const conflict = (key: MessageKey) => new AppException(key, HttpStatus.CONFLICT);
const notFound = () => new AppException('listing.errors.notFound', HttpStatus.NOT_FOUND);
const money = (amountMinor: bigint | number, currency: string) => ({
  amountMinor: Number(amountMinor),
  currency,
});

/**
 * Doping ve vitrin satın alma (Faz 8e, ADR-0056). Ürünler ilana tek tek, süreyle alınır; fiyat
 * yapılandırmadandır. Kartla ödeme kuruluşun sayfasında emanetsiz tahsil edilir ve bildirimle
 * kesinleşir; cüzdanla ödeme satıcının çekilebilir bakiyesinden aynı işlemde düşer. İade yoktur:
 * ilan kaldırılsa, satılsa veya süresi dolsa da doping süresi işler.
 */
@Injectable()
export class PromotionsService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly providers: PaymentProviders,
    private readonly pii: PiiCrypto,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Satıcının öne çıkarma ekranı: ürünler, fiyatlar, ilandaki dopingler, cüzdan bakiyesi. */
  async options(auth: AuthUser, listingId: string, now = new Date()) {
    const listing = await this.owned(auth, listingId);
    const market = auth.market;
    const config = getMarketConfig(market);
    const db = this.databases.db(market);
    const [current, purchases, balance, sources] = await Promise.all([
      db.listingPromotion.findMany({
        where: { listingId: listing.id, endsAt: { gt: now } },
        select: { kind: true, endsAt: true },
      }),
      db.promotionPurchase.findMany({
        where: { listingId: listing.id, userId: auth.userId },
        orderBy: { createdAt: 'desc' },
        take: RECENT_PURCHASES,
      }),
      ledger.balance(db, account.sellerAvailable(auth.userId)),
      this.creditSources(db, market, auth.userId, listing.categoryId, now),
    ]);
    const credits = await remainingCredits(db, auth.userId, sources);
    const best = credits.reduce<(typeof credits)[number] | null>(
      (top, c) => (top && top.remaining >= c.remaining ? top : c),
      null,
    );
    const until = latestEnds(current, now);
    const { products } = config.promotions;
    return {
      listing: { id: listing.id, title: listing.title, status: listing.status },
      purchasable: listing.status === 'ACTIVE',
      products: PROMOTION_KINDS.flatMap((kind) => {
        const options = products[kind];
        if (!options) return [];
        return [
          {
            kind,
            options: options.map((o) => ({
              days: o.days,
              price: money(o.priceMinor, config.currency),
            })),
            activeUntil: until.get(kind)?.toISOString() ?? null,
          },
        ];
      }),
      maxDaysAhead: config.promotions.maxDaysAhead,
      vatRateBps: config.finance.vatRateBps,
      wallet: money(balance > 0n ? balance : 0n, config.currency),
      // Mağaza kredisi: tek alım tek ayın kredisinden ödenir; en çok kalan gösterilir.
      credit: best
        ? {
            available: money(best.remaining, config.currency),
            renewsAt: best.source.end.toISOString(),
          }
        : null,
      purchases: purchases.map((p) => this.view(market, p)),
    };
  }

  /** İlanın kategorisinde harcanabilecek mağaza kredileri (ADR-0058). */
  private async creditSources(
    db: Prisma.TransactionClient,
    market: Market,
    userId: string,
    categoryId: string,
    now: Date,
  ): Promise<CreditSource[]> {
    const [root, subscriptions] = await Promise.all([
      rootCategory(db, categoryId),
      db.storeSubscription.findMany({
        where: { userId, cancelledAt: null, endsAt: { gt: now } },
        select: { plan: true, startsAt: true, endsAt: true, cancelledAt: true },
      }),
    ]);
    if (!root) return [];
    return creditSources(getMarketConfig(market).stores, subscriptions, root.key, now);
  }

  /**
   * Satın alma (`Idempotency-Key` zorunlu: çift tıklama iki kez ödemez). İlan yayında olmalı;
   * ürünün bitişi bugünden en çok `maxDaysAhead` gün ileride olabilir.
   */
  async purchase(
    auth: AuthUser,
    listingId: string,
    key: string | undefined,
    input: PurchaseInput,
    context: { readonly locale: Locale; readonly ip: string },
    now = new Date(),
  ) {
    if (!key || !IDEMPOTENCY_KEY.test(key)) {
      throw new AppException('payment.errors.idempotencyKeyRequired', HttpStatus.BAD_REQUEST);
    }
    const market = auth.market;
    const db = this.databases.db(market);
    const hash = requestHash({ listingId, ...input });
    return idempotent(db, `promotion:${auth.userId}`, key, hash, async () => {
      const listing = await this.owned(auth, listingId);
      if (listing.status !== 'ACTIVE') throw conflict('listing.errors.promotionNotActive');
      const config = getMarketConfig(market);
      const current = await db.listingPromotion.findMany({
        where: { listingId: listing.id, endsAt: { gt: now } },
        select: { kind: true, endsAt: true },
      });
      let items;
      try {
        items = priceItems(config.promotions, input.items);
        scheduleItems(items, latestEnds(current, now), now, config.promotions.maxDaysAhead);
      } catch (error) {
        if (!(error instanceof PromotionPlanError)) throw error;
        throw new AppException(`listing.errors.${error.code}`, HttpStatus.UNPROCESSABLE_ENTITY);
      }
      const amount = BigInt(totalOf(items));
      const data = {
        userId: auth.userId,
        listingId: listing.id,
        listingTitle: listing.title,
        method: input.method,
        items: items as unknown as Prisma.InputJsonValue,
        amountMinor: amount,
        currency: config.currency,
      };

      if (input.method === 'CREDIT') {
        const sources = await this.creditSources(db, market, auth.userId, listing.categoryId, now);
        if (sources.length === 0) throw creditInsufficient();
        const row = await db.$transaction(async (tx) => {
          const creditGrantId = await spendCredit(tx, auth.userId, data.currency, sources, amount);
          const created = await tx.promotionPurchase.create({ data: { ...data, creditGrantId } });
          await fulfillPurchase(tx, created, now);
          return tx.promotionPurchase.findUniqueOrThrow({ where: { id: created.id } });
        });
        return { purchase: this.view(market, row), redirectUrl: null };
      }

      if (input.method === 'WALLET') {
        const row = await db.$transaction(async (tx) => {
          await reserveWalletBalance(tx, auth.userId, amount, now);
          const created = await tx.promotionPurchase.create({ data });
          await fulfillPurchase(tx, created, now);
          return tx.promotionPurchase.findUniqueOrThrow({ where: { id: created.id } });
        });
        return { purchase: this.view(market, row), redirectUrl: null };
      }

      const provider = this.providers.for(market);
      const row = await db.promotionPurchase.create({ data: { ...data, provider: provider.name } });
      const user = await db.user.findUniqueOrThrow({
        where: { id: auth.userId },
        select: { emailEnc: true },
      });
      const session = await provider.chargeDirect({
        market,
        reference: row.id,
        amount: { amountMinor: Number(amount), currency: config.currency },
        description: listing.title,
        buyer: {
          userId: auth.userId,
          email: this.pii.decrypt(market, user.emailEnc),
          ip: context.ip,
        },
        locale: context.locale,
        returnUrl: localizedUrl(
          perMarket(this.env, 'APP_BASE_URL', market),
          context.locale,
          'accountListingPromote',
          undefined,
          { id: listing.id },
        ),
      });
      const updated = await db.promotionPurchase.update({
        where: { id: row.id },
        data: { sessionRef: session.sessionRef },
      });
      return { purchase: this.view(market, updated), redirectUrl: session.redirectUrl };
    });
  }

  /**
   * Finans ekibi: doping satışları (`page` sıfırdan). Dönem verilirse ödenmişlerde ödeme anına,
   * diğerlerinde oluşturulma anına göre süzülür; toplam ve adet süzgecin tamamı içindir.
   */
  async list(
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
    const where: Prisma.PromotionPurchaseWhereInput = {
      status,
      ...(window ? (status === 'PAID' ? { paidAt: window } : { createdAt: window }) : {}),
    };
    const [rows, count, sum] = await Promise.all([
      db.promotionPurchase.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: filter.page * PROMOTION_PAGE_SIZE,
        take: PROMOTION_PAGE_SIZE + 1,
      }),
      db.promotionPurchase.count({ where }),
      // Krediyle alımlar gelir değildir (abonelikte tahsil edildi): toplama girmez.
      db.promotionPurchase.aggregate({
        where: { AND: [where, { method: { not: 'CREDIT' } }] },
        _sum: { amountMinor: true },
      }),
    ]);
    return {
      items: rows.slice(0, PROMOTION_PAGE_SIZE).map((p) => ({
        ...this.view(market, p),
        sellerId: encodeId(market, p.userId),
        listingId: p.listingId,
      })),
      hasMore: rows.length > PROMOTION_PAGE_SIZE,
      count,
      sum: money(sum._sum.amountMinor ?? 0n, currency),
    };
  }

  private async owned(auth: AuthUser, id: string) {
    const listing = UUID.test(id)
      ? await this.databases.db(auth.market).listing.findUnique({
          where: { id },
          select: { id: true, sellerId: true, title: true, status: true, categoryId: true },
        })
      : null;
    // Başkasının ilanı da "bulunamadı" (varlığı sızdırılmaz).
    if (!listing || listing.sellerId !== auth.userId) throw notFound();
    return listing;
  }

  private view(market: Market, p: PromotionPurchase) {
    return {
      id: encodeId(market, p.id),
      listingTitle: p.listingTitle,
      method: p.method,
      status: p.status,
      items: storedItems(p.items).map((item) => ({
        kind: item.kind,
        days: item.days,
        price: money(item.priceMinor, p.currency),
      })),
      amount: money(p.amountMinor, p.currency),
      createdAt: p.createdAt.toISOString(),
      paidAt: p.paidAt?.toISOString() ?? null,
    };
  }
}
