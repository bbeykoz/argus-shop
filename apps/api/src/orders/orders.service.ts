import { timingSafeEqual } from 'node:crypto';
import {
  getMarketConfig,
  isDepositCategory,
  localizedUrl,
  QuoteError,
  quoteDeposit,
  quoteOrder,
  type OrderQuote,
} from '@argus/config';
import type { MessageKey } from '@argus/i18n';
import {
  CLOSED_STATUSES,
  decodeId,
  encodeId,
  HANDOVER_QR_PREFIX,
  money,
  needsAttention,
  type Currency,
  type Locale,
  type Market,
  type Money,
} from '@argus/types';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { AppException, type FieldIssue } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import { idsAfter, inIdOrder, matchingIds, TITLE_SCAN } from '../common/title-search.js';
import { ENV, perMarket, type Env } from '../config/env.js';
import { CouponError, type CouponTarget, type CouponUse } from '../coupons/coupon-apply.js';
import { CouponsService, type AppliedCoupon } from '../coupons/coupons.service.js';
import {
  applyMultiBuys,
  type MultiBuyProgress,
  type RunningMultiBuy,
} from '../multi-buy/multi-buy-apply.js';
import { MultiBuyService } from '../multi-buy/multi-buy.service.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { CodeRaceError, reserveStock, reserveUnits } from '../digital/code-stock.js';
import { accountSaleBanned, digitalDeliveryOf } from '../digital/digital-codes.service.js';
import type {
  CheckoutGroup,
  DigitalDelivery,
  Listing,
  ListingVariant,
  Order,
  OrderStatus,
  Prisma,
} from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { FeesService } from '../payments/fees.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import { normalizeMobile } from '../phone/phone-number.js';
import { RiskService } from '../risk/risk.service.js';
import type { DeliveryAddress } from '../shipping/carrier.provider.js';
import { account, ledger } from '../ledger/ledger.js';
import { addBusinessDays, addDays, addHours, addMinutes } from './deadlines.js';
import { assertIdempotencyKey, idempotent, requestHash } from './idempotency.js';
import type { OrderEvent } from './order-machine.js';
import { OrderNotifier } from './order-notifier.service.js';
import { OrderTransitions } from './order-transitions.service.js';
import { orderActions, orderSummary, quoteView, type OrderRole } from './order-view.js';
import type {
  AddressInput,
  AppointmentInput,
  CreateOrderInput,
  OrderState,
  QuoteInput,
} from './orders.schemas.js';
import { safePaymentEnabled } from './safe-payment.js';
import { listingCovers } from '../listings/listing-covers.js';
import { StorageService } from '../storage/storage.service.js';
import { variantLabels } from '../variants/variant-labels.js';
import { titleWithVariant, variantPrice } from '../variants/variant-rules.js';

export const ORDERS_PAGE = 20;
/** Sıra bekleyenler sayılırken taranan en çok açık sipariş. */
const WAITING_SCAN = 1_000;

/** Sipariş özetine ilanın kapağı eklenir; ilanın fotoğrafı yoksa boştur. */
const withCover = <T extends { readonly listing: { readonly id: string } }>(
  view: T,
  covers: ReadonlyMap<string, string>,
) => ({ ...view, listing: { ...view.listing, cover: covers.get(view.listing.id) ?? null } });

/**
 * Satıcıya gösterilmeyen siparişler: ödenmemiş veya ödenmeden düşmüş. Kapıda ödemede iptal
 * edilen sipariş satıcıyı ilgilendirir (gönderi hazırlamış olabilir), görünür.
 */
const sellerCanSee = (o: Pick<Order, 'status' | 'fulfillment'>) =>
  o.status !== 'PENDING_PAYMENT' &&
  (o.status !== 'CANCELLED' || o.fulfillment === 'CASH_ON_DELIVERY');
const SELLER_VISIBLE = {
  OR: [
    { status: { notIn: ['PENDING_PAYMENT', 'CANCELLED'] as OrderStatus[] } },
    { status: 'CANCELLED' as const, fulfillment: 'CASH_ON_DELIVERY' as const },
  ],
};
/** Liste süzgecinin durumları (ADR-0146). */
const STATUSES_OF: Readonly<Record<OrderState, OrderStatus[]>> = {
  open: [
    'PENDING_PAYMENT',
    'AWAITING_SHIPMENT',
    'PAID',
    'SHIPPED',
    'DELIVERED',
    'REFUND_REQUESTED',
    'DISPUTED',
  ],
  completed: ['COMPLETED'],
  cancelled: ['CANCELLED', 'REFUNDED'],
};
/** Açık kapıda ödemeli sipariş durumları (alıcı sınırı). */
const COD_OPEN: OrderStatus[] = ['AWAITING_SHIPMENT', 'SHIPPED'];

const conflict = (key: MessageKey) => new AppException(key, HttpStatus.CONFLICT);
const notFound = () => new AppException('payment.errors.orderNotFound', HttpStatus.NOT_FOUND);
const validation = (fields: readonly FieldIssue[]) =>
  new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, { fields });
const outOfStock = () => conflict('digital.errors.outOfStock');
const isUniqueViolation = (error: unknown) =>
  (error as { code?: unknown } | null)?.code === 'P2002';
/** Hazırlıkla yazım arasında satıcı seçeneği kaldırdı (ADR-0138). */
const isMissingVariant = (error: unknown) => (error as { code?: unknown } | null)?.code === 'P2003';
/** Aynı kodlara aynı anda talip olan siparişlerde yeniden deneme sayısı (ADR-0038). */
const CODE_RACE_ATTEMPTS = 3;

/** Dijital siparişin stoğu: adet, teslim türü, kullanılabilir kod sayısı. */
interface DigitalStock {
  readonly delivery: DigitalDelivery;
  readonly available: number;
  readonly maxQuantity: number;
  /** Hesap devri destek görevlisi aracılığıyla (satıcı ilanda seçer; aracılık komisyonu). */
  readonly mediated: boolean;
}

/** Alıcı; girişsiz sepet önizlemesinde `userId` yoktur (giydirme d5). */
export interface OrderBuyer {
  readonly market: Market;
  readonly userId: string | null;
}

type ContextListing = Listing & { category: { listingType: string } };

/**
 * Satın alma koşullarının verisi (giydirme d5): ilan kümesi için bir kez yüklenir. Sepet her
 * satırı aynı kurallardan geçirir ama sorgu sayısı ürün sayısıyla artmaz.
 */
export interface OrderContext {
  readonly listings: ReadonlyMap<string, ContextListing>;
  /** Alıcıyla aralarında engel olan satıcılar. */
  readonly blockedSellers: ReadonlySet<string>;
  /** Kuruluş kaydı etkin satıcılar. */
  readonly readySellers: ReadonlySet<string>;
  /** Tatildeki satıcılar (ADR-0136). */
  readonly awaySellers: ReadonlySet<string>;
  /** Dijital ilanlarda dağıtılabilir kod sayısı. */
  readonly codes: ReadonlyMap<string, number>;
  /** Seçenekli ürünlerin seçenekleri (ADR-0138), kimliğine göre. */
  readonly variants: ReadonlyMap<string, ListingVariant>;
}

export interface PreparedOrder {
  readonly listing: Listing;
  /** Alınan seçenek; seçeneksiz üründe null. */
  readonly variant: ListingVariant | null;
  readonly offerId: string | null;
  readonly quantity: number;
  readonly digital: DigitalStock | null;
  /** Adet ilanın stok sayacından ayrılır (mağaza ürünü, ADR-0101). */
  readonly stocked: boolean;
  /** Bu alıcının şu an seçebileceği en çok adet (tek üründe 1). */
  readonly maxQuantity: number;
  readonly quote: OrderQuote;
  /** Kuponlu tutarlar (ADR-0119); kapıda ödeme ve kaporada kupon geçmez. */
  readonly discounted: CouponTarget['discounted'];
  /** Uygulanan çoklu alım kampanyası (ADR-0144); tutarı `quote.multiBuy`. */
  readonly multiBuyId: string | null;
  /** Kampanyalı tutarlar; teklifte, kapıda ödemede ve kaporada kampanya geçmez (null). */
  readonly multiBuyPriced: ((multiBuyMinor: number) => PricedOrder) | null;
  /** Kökten yaprağa kategori anahtarları. */
  readonly categoryKeys: readonly string[];
  readonly sellerReady: boolean;
}

/** Tutarlar ve üstüne kupon uygulama işlevi. */
type PricedOrder = Pick<PreparedOrder, 'quote' | 'discounted'>;

/** Kuponun önizlemedeki sonucu: indirim veya geçmeme nedeni. */
export type CouponOutcome =
  | {
      readonly code: string;
      readonly discount: Money;
      readonly error: null;
      readonly missing: null;
    }
  | {
      readonly code: string;
      readonly discount: null;
      readonly error: MessageKey;
      /** Alt sınıra kalan tutar. */
      readonly missing: Money | null;
    };

/** Yazılmaya hazır sipariş: koşullar ve adres doğrulandı, tutarlar kesin, skor hesaplandı. */
export interface OrderDraft {
  readonly listing: Listing;
  readonly digital: DigitalStock | null;
  readonly risk: Awaited<ReturnType<RiskService['assessOrder']>> | null;
  readonly data: Prisma.OrderUncheckedCreateInput;
}

/** Birlikte ödenecek siparişler (sepet, ADR-0100). */
export type NewCheckoutGroup = Pick<CheckoutGroup, 'currency' | 'totalMinor' | 'paymentDeadline'>;

/**
 * Siparişler (Faz 5c, ADR-0032): "Hemen Al" veya kabul edilen tekliften sipariş, ilanın
 * rezervasyonu, ödeme sayfası, alıcı ve satıcının işlemleri. Durum değişiklikleri
 * `OrderTransitions` üzerinden (ADR-0030).
 */
@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly databases: DatabaseRouter,
    private readonly catalog: CatalogService,
    private readonly payments: PaymentsService,
    private readonly transitions: OrderTransitions,
    private readonly pii: PiiCrypto,
    private readonly notifier: OrderNotifier,
    private readonly fees: FeesService,
    private readonly risk: RiskService,
    private readonly storage: StorageService,
    private readonly coupons: CouponsService,
    private readonly multiBuys: MultiBuyService,
  ) {}

  /** Ödeme sayfası önizlemesi: gösterilen tutar tahsil edilecek tutarın aynısıdır. */
  async quote(auth: AuthUser, locale: Locale, input: QuoteInput) {
    const { market } = auth;
    const offers = await this.applyMultiBuys(market, [await this.prepare(auth, input)]);
    const { lines, coupon } = await this.previewCoupon(auth, offers.lines, input.coupon);
    const prepared = lines[0]!;
    const shipping = getMarketConfig(market).shipping;
    return {
      amounts: quoteView(prepared.quote),
      coupon,
      multiBuys: await this.multiBuys.progressViews(market, locale, offers.rules, offers.progress),
      quantity: prepared.quantity,
      stocked: prepared.stocked,
      maxQuantity: prepared.maxQuantity,
      digital: prepared.digital
        ? {
            delivery: prepared.digital.delivery,
            available: prepared.digital.available,
            maxQuantity: prepared.digital.maxQuantity,
            mediated: prepared.digital.mediated,
          }
        : null,
      sellerReady: prepared.sellerReady,
      pointDelivery: shipping.pointDelivery,
      postalCode: shipping.postalCode,
    };
  }

  /**
   * Siparişi açar ve ilanı rezerve eder; ödeme sayfasının adresini döner. `Idempotency-Key`
   * zorunlu: çift tıklama ve yeniden deneme tek sipariş üretir. Ödeme sayfası açılamazsa sipariş
   * yine açılır (`checkout: null`); istemci `pay` ile yeniden dener.
   */
  async create(
    auth: AuthUser,
    locale: Locale,
    meta: RequestMeta,
    key: string | undefined,
    input: CreateOrderInput,
    now = new Date(),
  ) {
    assertIdempotencyKey(key);
    const market = auth.market;
    const db = this.databases.db(market);
    return idempotent(db, `order.create:${auth.userId}`, key, requestHash(input), async () => {
      const prepared = await this.prepare(auth, input);
      const offers = await this.applyMultiBuys(market, [prepared], now);
      const { lines, use } = await this.applyCoupon(auth, offers.lines, input.coupon, now);
      const draft = await this.draft(auth, input, meta, now, lines[0]);
      const { orders } = await this.place(market, auth.userId, [draft], now, { coupon: use });
      const order = orders[0]!;
      let checkout: { paymentId: string; redirectUrl: string } | null = null;
      if (order.fulfillment === 'CASH_ON_DELIVERY') {
        // Kapıda ödemede ödeme olayı yok: satıcı sipariş açılınca haber alır.
        await this.notifier.codPlaced(market, order);
        return { order: orderSummary(market, order, 'buyer', now), checkout };
      }
      try {
        checkout = await this.checkout(market, order, locale, meta, now);
      } catch (error) {
        this.logger.warn(`Ödeme sayfası açılamadı (sipariş ${order.id}): ${String(error)}`);
      }
      return { order: orderSummary(market, order, 'buyer', now), checkout };
    });
  }

  /**
   * Mağazaların çoklu alım kampanyalarını satırlara uygular (ADR-0144). Kampanya kendiliğinden
   * geçer, kod istemez; kupon bundan sonra uygulanır.
   */
  async applyMultiBuys(market: Market, lines: readonly PreparedOrder[], now = new Date()) {
    const rules = await this.multiBuys.running(
      market,
      lines.filter((line) => line.multiBuyPriced).map((line) => line.listing.sellerId),
      now,
    );
    if (rules.length === 0) return { lines, rules, progress: [] as readonly MultiBuyProgress[] };
    const applied = applyMultiBuys<PricedOrder>(
      rules satisfies readonly RunningMultiBuy[],
      lines.map((line) => ({
        sellerId: line.listing.sellerId,
        categoryKeys: line.categoryKeys,
        unitMinor: Number(variantPrice(line.listing.priceMinor!, line.variant)),
        quantity: line.quantity,
        priced: line.multiBuyPriced,
      })),
    );
    return {
      lines: lines.map((line, i): PreparedOrder => {
        const found = applied.lines[i];
        return found ? { ...line, ...found.priced, multiBuyId: found.id } : line;
      }),
      rules,
      progress: applied.progress,
    };
  }

  /** Kuponu satırlara uygular; geçmezse `CouponError`. Kod yoksa satırlar değişmez. */
  async applyCoupon(
    auth: AuthUser,
    lines: readonly PreparedOrder[],
    code: string | undefined,
    now = new Date(),
  ): Promise<{ lines: readonly PreparedOrder[]; use: AppliedCoupon | null }> {
    if (!code) return { lines, use: null };
    const targets = lines.map(({ listing, offerId, multiBuyId, quote, discounted }) => ({
      sellerId: listing.sellerId,
      offerId,
      multiBuy: multiBuyId !== null,
      quote,
      discounted,
    }));
    const use = await this.coupons.apply(auth.market, auth.userId, code, targets, now);
    return { lines: lines.map((line, i) => ({ ...line, quote: use.quotes[i]! })), use };
  }

  /** Önizleme: geçmeyen kupon hata vermez, nedeni tutarlarla birlikte döner. */
  async previewCoupon(
    auth: AuthUser,
    lines: readonly PreparedOrder[],
    code: string | undefined,
    now = new Date(),
  ): Promise<{ lines: readonly PreparedOrder[]; coupon: CouponOutcome | null }> {
    if (!code) return { lines, coupon: null };
    const currency = getMarketConfig(auth.market).currency;
    try {
      const applied = await this.applyCoupon(auth, lines, code, now);
      const { code: saved, discountMinor } = applied.use!;
      return {
        lines: applied.lines,
        coupon: {
          code: saved,
          discount: money(discountMinor, currency),
          error: null,
          missing: null,
        },
      };
    } catch (error) {
      if (!(error instanceof CouponError)) throw error;
      const missing = error.missingMinor === null ? null : money(error.missingMinor, currency);
      return { lines, coupon: { code, discount: null, error: error.key, missing } };
    }
  }

  /**
   * Siparişin koşullarını, adresini ve skorunu hazırlar; hiçbir şey yazmaz. Sepet aynı taslağı
   * her ürün için üretir ve hepsini birlikte yazar.
   */
  async draft(
    auth: AuthUser,
    input: CreateOrderInput,
    meta: RequestMeta,
    now: Date,
    prepared?: PreparedOrder,
    /** Sepet tek tahsilattır: skor ürüne değil bütününe bakar. */
    basket?: { readonly orders: number; readonly totalMinor: bigint },
  ): Promise<OrderDraft> {
    const market = auth.market;
    const {
      listing,
      variant,
      offerId,
      multiBuyId,
      quote,
      sellerReady,
      quantity,
      digital,
      stocked,
    } = prepared ?? (await this.prepare(auth, input));
    if (!sellerReady) throw conflict('payment.errors.sellerNotReady');
    // Elle teslimde satıcının neye teslim edeceği (karakter adı, sunucu) siparişte gelir.
    const buyerNote = digital?.delivery === 'MANUAL' ? input.buyerNote : undefined;
    if (digital?.delivery === 'MANUAL' && !buyerNote) {
      throw validation([{ field: 'buyerNote', code: 'required' }]);
    }
    const cod = input.fulfillment === 'CASH_ON_DELIVERY';
    const shipping = input.fulfillment === 'SHIPPING' || cod;
    const address = shipping ? await this.resolveAddress(market, input.address, cod) : null;
    const config = getMarketConfig(market);
    if (cod) await this.assertCodAllowed(market, auth.userId, listing.sellerId, now);
    const { shipBusinessDays, shipGraceHours, autoRefundDays } = config.payments.timers;
    const codShipDeadline = addHours(
      addBusinessDays(now, shipBusinessDays, config.timeZone, config.holidays),
      shipGraceHours,
    );
    const big = (m: { amountMinor: number }) => BigInt(m.amountMinor);
    // Dolandırıcılık skoru (ADR-0047): ödeme alınır, yüksek skorda kazanç RISK onayına kadar
    // bekler. Kapıda ödemede emanet yok: skor hesaplanmaz.
    const risk = cod
      ? null
      : await this.risk.assessOrder(
          market,
          {
            buyerId: auth.userId,
            sellerId: listing.sellerId,
            listingId: listing.id,
            amountMinor: basket?.totalMinor ?? big(quote.buyerTotal),
            ...(basket ? { orders: basket.orders } : {}),
          },
          meta,
          now,
        );
    const data = {
      listingId: listing.id,
      listingTitle: variant ? await this.variantTitle(market, listing, variant) : listing.title,
      variantId: variant?.id ?? null,
      sellerId: listing.sellerId,
      buyerId: auth.userId,
      offerId,
      fulfillment: input.fulfillment,
      quantity,
      stockReserved: stocked,
      digitalDelivery: digital?.delivery ?? null,
      mediated: digital?.mediated ?? false,
      currency: listing.currency,
      itemMinor: big(quote.item),
      discountMinor: big(quote.discount),
      discountSource: quote.discountSource,
      multiBuyMinor: big(quote.multiBuy),
      multiBuyId,
      shippingMinor: big(quote.shipping),
      shippingPayer: quote.shippingPayer,
      buyerServiceFeeMinor: big(quote.buyerServiceFee),
      buyerTotalMinor: big(quote.buyerTotal),
      sellerCommissionMinor: big(quote.sellerCommission),
      sellerShippingMinor: big(quote.sellerShipping),
      sellerNetMinor: big(quote.sellerNet),
      // Kapıda ödemede online ödeme yok: kargolama süresi hemen başlar.
      ...(cod
        ? {
            status: 'AWAITING_SHIPMENT' as const,
            paymentDeadline: now,
            shipDeadline: codShipDeadline,
            autoRefundAt: addDays(codShipDeadline, autoRefundDays),
          }
        : { paymentDeadline: addMinutes(now, config.payments.timers.paymentMinutes) }),
      parcelSize: shipping ? listing.parcelSize : null,
      deliveryAddressEnc: address ? this.pii.encrypt(market, JSON.stringify(address)) : null,
      buyerNoteEnc: buyerNote ? this.pii.encrypt(market, buyerNote) : null,
      riskScore: risk?.score ?? null,
      riskHoldAt: risk?.review ? now : null,
    };
    return { listing, digital, risk, data };
  }

  /** Seçenek başlığın dilinde yazılır: "Pamuklu tişört (M, Siyah)". */
  private async variantTitle(market: Market, listing: Listing, variant: ListingVariant) {
    const labels = await variantLabels(this.catalog, market, listing.originalLocale, [variant]);
    return titleWithVariant(listing.title, labels.get(variant.id) ?? '');
  }

  /**
   * Taslakları tek işlemde yazar ve ilanları ayırır: ya hepsi ya hiçbiri. Birden çok ürün her
   * zaman ilan sırasıyla ayrılır; aynı ürünlere talip iki sepet birbirini kilitlemez. Kupon hakkı
   * da aynı işlemde ayrılır: sipariş açılamazsa hak harcanmaz.
   */
  async place(
    market: Market,
    buyerId: string,
    drafts: readonly OrderDraft[],
    now: Date,
    options: { checkoutGroup?: NewCheckoutGroup; coupon?: CouponUse | null } = {},
  ): Promise<{ orders: Order[]; group: CheckoutGroup | null }> {
    const db = this.databases.db(market);
    const sorted = [...drafts].sort((a, b) => (a.listing.id < b.listing.id ? -1 : 1));
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await db.$transaction(async (tx) => {
          const group = options.checkoutGroup
            ? await tx.checkoutGroup.create({ data: { ...options.checkoutGroup, buyerId } })
            : null;
          const redemptionId = options.coupon
            ? await this.coupons.reserve(tx, buyerId, options.coupon, now)
            : null;
          const orders: Order[] = [];
          for (const draft of sorted) {
            const links = {
              checkoutGroupId: group?.id ?? null,
              // Kuponun geçmediği ürün hakka bağlanmaz: iptali kuponu etkilemez.
              couponRedemptionId: draft.data.discountSource ? redemptionId : null,
            };
            orders.push(await this.placeOne(tx, buyerId, draft, links, now));
          }
          return { orders, group };
        });
      } catch (error) {
        if (error instanceof CodeRaceError) {
          if (attempt < CODE_RACE_ATTEMPTS) continue;
          throw outOfStock();
        }
        // Aynı anda gelen ikinci sipariş: açık sipariş tekilliği (veritabanı güvencesi).
        if (isUniqueViolation(error)) throw conflict('payment.errors.listingUnavailable');
        if (isMissingVariant(error) && drafts.some((draft) => draft.data.variantId)) {
          throw conflict('payment.errors.variantUnavailable');
        }
        throw error;
      }
    }
  }

  private async placeOne(
    tx: Prisma.TransactionClient,
    buyerId: string,
    { listing, digital, risk, data }: OrderDraft,
    links: Pick<Order, 'checkoutGroupId' | 'couponRedemptionId'>,
    now: Date,
  ): Promise<Order> {
    if (data.offerId && (await tx.order.findUnique({ where: { offerId: data.offerId } }))) {
      throw conflict('payment.errors.offerUnavailable');
    }
    // Skor kaydı siparişle aynı işlemde (sipariş yoksa kayıt da yok).
    const create = async () => {
      const created = await tx.order.create({ data: { ...data, ...links } });
      if (risk) await this.risk.record(tx, { orderId: created.id }, buyerId, risk);
      return created;
    };
    // Dijital kodda ilan yayında kalır; stok siparişe ayrılan kodlarla düşer (ADR-0038).
    if (digital) {
      const created = await create();
      if (!(await reserveStock(tx, created, now, buyerId))) throw outOfStock();
      return created;
    }
    // Mağaza stoğu (ADR-0101): ilan yayında kalır, adet sayaçtan koşullu düşer.
    if (data.stockReserved) {
      const created = await create();
      if (!(await reserveUnits(tx, created))) throw outOfStock();
      return created;
    }
    // Bu arada stok girildiyse ürün artık tek değildir: alıcı güncel ilanla yeniden dener.
    const { count } = await tx.listing.updateMany({
      where: { id: listing.id, status: 'ACTIVE', stock: null },
      data: { status: 'RESERVED' },
    });
    if (count === 0) throw conflict('payment.errors.listingUnavailable');
    await tx.listingEvent.create({
      data: { listingId: listing.id, fromStatus: 'ACTIVE', toStatus: 'RESERVED', actorId: buyerId },
    });
    return create();
  }

  /** Ödenmemiş siparişin ödeme sayfasını yeniden açar (ör. kart reddinden sonra). */
  async pay(auth: AuthUser, locale: Locale, meta: RequestMeta, publicId: string, now = new Date()) {
    const { order, role } = await this.locate(auth, publicId);
    if (role !== 'buyer') throw notFound();
    // Sepetten açılan sipariş tek başına ödenmez: grubun ortak oturumu açılır (ADR-0100).
    if (order.checkoutGroupId) {
      const group = await this.databases
        .db(auth.market)
        .checkoutGroup.findUniqueOrThrow({ where: { id: order.checkoutGroupId } });
      return this.groupCheckout(auth.market, group, locale, meta, now);
    }
    return this.checkout(auth.market, order, locale, meta, now);
  }

  async list(
    auth: AuthUser,
    role: OrderRole,
    cursor: string | undefined,
    { q, state }: { readonly q?: string | undefined; readonly state?: OrderState | undefined } = {},
    now = new Date(),
  ) {
    const rows = await this.listRows(
      auth,
      {
        AND: [
          role === 'buyer'
            ? { buyerId: auth.userId }
            : { sellerId: auth.userId, ...SELLER_VISIBLE },
          ...(state ? [{ status: { in: STATUSES_OF[state] } }] : []),
        ],
      },
      cursor,
      q,
    );
    const page = rows.slice(0, ORDERS_PAGE);
    const covers = await listingCovers(
      this.databases.db(auth.market),
      this.storage,
      page.map((o) => o.listingId),
    );
    return {
      items: page.map((o) => withCover(orderSummary(auth.market, o, role, now), covers)),
      nextCursor: rows.length > ORDERS_PAGE ? (page.at(-1)?.id ?? null) : null,
    };
  }

  /** Sayfanın siparişleri (bir fazlasıyla); metin verilirse ürün adında aranır. */
  private async listRows(
    auth: AuthUser,
    where: Prisma.OrderWhereInput,
    cursor: string | undefined,
    q: string | undefined,
  ) {
    const db = this.databases.db(auth.market);
    const orderBy = [{ createdAt: 'desc' as const }, { id: 'desc' as const }];
    if (!q) {
      return db.order.findMany({
        where,
        orderBy,
        take: ORDERS_PAGE + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
    }
    const all = await db.order.findMany({
      where,
      orderBy,
      take: TITLE_SCAN,
      select: { id: true, listingTitle: true },
    });
    const found = matchingIds(
      all.map((o) => ({ id: o.id, title: o.listingTitle })),
      q,
    );
    const ids = idsAfter(found, cursor, ORDERS_PAGE + 1);
    return inIdOrder(await db.order.findMany({ where: { id: { in: ids } } }), ids);
  }

  /** Kullanıcının sırasında olan açık siparişler: alış ve satış ayrı (hesap özeti). */
  async waiting(auth: AuthUser, now = new Date()): Promise<Record<OrderRole, number>> {
    const db = this.databases.db(auth.market);
    const count = async (role: OrderRole) => {
      const open = await db.order.findMany({
        where: {
          status: { notIn: [...CLOSED_STATUSES] },
          ...(role === 'buyer'
            ? { buyerId: auth.userId }
            : { sellerId: auth.userId, ...SELLER_VISIBLE }),
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: WAITING_SCAN,
      });
      return open.filter((o) => needsAttention(orderActions(o, role, now))).length;
    };
    const [buyer, seller] = await Promise.all([count('buyer'), count('seller')]);
    return { buyer, seller };
  }

  /** Ayrıntı: olay geçmişi, gönderi ve teslim adresi (satıcıya ödemeden sonra). */
  async detail(auth: AuthUser, publicId: string, now = new Date()) {
    const { order, role } = await this.locate(auth, publicId);
    const db = this.databases.db(auth.market);
    const [covers, events, shipment, dispute] = await Promise.all([
      listingCovers(db, this.storage, [order.listingId]),
      db.orderEvent.findMany({ where: { orderId: order.id }, orderBy: { createdAt: 'asc' } }),
      db.shipment.findUnique({
        where: { orderId_kind: { orderId: order.id, kind: 'OUTBOUND' } },
      }),
      db.dispute.findUnique({
        where: { orderId: order.id },
        select: { status: true, outcome: true },
      }),
    ]);
    const tracking = shipment
      ? await db.shipmentEvent.findMany({
          where: { shipmentId: shipment.id },
          orderBy: { occurredAt: 'asc' },
        })
      : [];
    return {
      ...withCover(orderSummary(auth.market, order, role, now), covers),
      // Uyuşmazlık sayfasının bağlantısı için (ayrıntı `GET /v1/orders/:id/dispute`, Faz 7g).
      dispute: dispute ? { status: dispute.status, outcome: dispute.outcome } : null,
      events: events.map((e) => ({
        event: e.event,
        from: e.from,
        to: e.to,
        actor: e.actor,
        createdAt: e.createdAt.toISOString(),
      })),
      shipment: shipment
        ? {
            carrier: shipment.carrier,
            mode: shipment.mode,
            status: shipment.status,
            trackingNumber: shipment.trackingNumber,
            // Gönderi kodu ve etiket yalnızca satıcıya (kargoya veren).
            shipmentCode: role === 'seller' ? shipment.shipmentCode : null,
            labelUrl: role === 'seller' ? shipment.labelUrl : null,
            events: tracking.map((t) => ({
              status: t.status,
              location: t.location,
              occurredAt: t.occurredAt.toISOString(),
            })),
          }
        : null,
      address: order.deliveryAddressEnc
        ? (JSON.parse(this.pii.decrypt(auth.market, order.deliveryAddressEnc)) as DeliveryAddress)
        : null,
    };
  }

  /** Alıcı veya satıcının durum işlemi (onay, iptal). Uyuşmazlık `DisputesService`te. */
  async act(
    auth: AuthUser,
    publicId: string,
    action: 'approve' | 'cancel' | 'forfeit',
    meta: RequestMeta,
    now = new Date(),
  ) {
    const { order, role } = await this.locate(auth, publicId);
    if (action === 'forfeit') {
      // Kapora (ADR-0060): alıcı vazgeçti, kapora satıcıya geçer. Satıcı bu olayı tetikleyemez.
      if (role !== 'buyer') throw conflict('payment.errors.invalidTransition');
      const { order: updated } = await this.transitions.apply(
        auth.market,
        order.id,
        'depositForfeited',
        { actor: 'BUYER', actorId: auth.userId, meta, now },
      );
      return orderSummary(auth.market, updated, role, now);
    }
    const cod = order.fulfillment === 'CASH_ON_DELIVERY';
    const cancel: OrderEvent =
      role === 'buyer'
        ? cod
          ? 'codCancelledByBuyer'
          : 'cancelledByBuyer'
        : cod
          ? 'codCancelledBySeller'
          : 'cancelledBySeller';
    const event: OrderEvent = action === 'approve' ? 'approved' : cancel;
    const { order: updated } = await this.transitions.apply(auth.market, order.id, event, {
      actor: role === 'buyer' ? 'BUYER' : 'SELLER',
      actorId: auth.userId,
      meta,
      now,
    });
    return orderSummary(auth.market, updated, role, now);
  }

  /**
   * Kapora randevusu (Faz 8h, ADR-0060): satıcı ödenmiş kaporada noter veya tapu randevusunu
   * girer; randevu saatine kadar market sınırı kadar değiştirebilir. Randevu girilince otomatik
   * iade süresi kalkar; saat geçince `appointmentPassed` alıcının onay süresini başlatır.
   * Durum geçişi değildir: kayıt `appointmentSet` olayıyla tutulur.
   */
  async setAppointment(
    auth: AuthUser,
    publicId: string,
    input: AppointmentInput,
    meta: RequestMeta,
    now = new Date(),
  ) {
    const { order, role } = await this.locate(auth, publicId);
    if (role !== 'seller' || order.fulfillment !== 'DEPOSIT' || order.status !== 'PAID') {
      throw conflict('payment.errors.invalidTransition');
    }
    const market = auth.market;
    const config = getMarketConfig(market);
    const rules = config.deposit;
    const changing = order.appointmentAt !== null;
    if (changing && order.appointmentAt! <= now) throw conflict('payment.errors.tooLate');
    if (changing && order.appointmentChanges >= rules.maxReschedules) {
      throw conflict('payment.errors.rescheduleLimit');
    }
    const at = new Date(input.at);
    const latest = addDays(order.paidAt ?? now, rules.maxAppointmentDays);
    if (at <= now) throw validation([{ field: 'at', code: 'too_small' }]);
    if (at > latest) throw validation([{ field: 'at', code: 'too_big' }]);
    // Randevu hatırlatma penceresinin içindeyse ayrıca hatırlatılmaz (randevu bildirimi yeter).
    const window = config.payments.timers.reminderHours * 3_600_000;
    const note = input.note.replace(/\s+/g, ' ');
    const db = this.databases.db(market);
    const updated = await db.$transaction(async (tx) => {
      const { count } = await tx.order.updateMany({
        where: { id: order.id, status: 'PAID', version: order.version },
        data: {
          appointmentAt: at,
          appointmentKind: input.kind,
          appointmentNote: note,
          appointmentChanges: changing ? { increment: 1 } : undefined,
          appointmentReminderAt: at.getTime() - now.getTime() <= window ? now : null,
          autoRefundAt: null,
          version: { increment: 1 },
        },
      });
      if (count === 0) throw conflict('payment.errors.conflict');
      await tx.orderEvent.create({
        data: {
          orderId: order.id,
          event: changing ? 'appointmentChanged' : 'appointmentSet',
          from: 'PAID',
          to: 'PAID',
          actor: 'SELLER',
          actorId: auth.actorId ?? auth.userId,
          ip: meta.ip,
          userAgent: meta.userAgent ?? null,
          metadata: { at: at.toISOString(), kind: input.kind },
        },
      });
      return tx.order.findUniqueOrThrow({ where: { id: order.id } });
    });
    await this.notifier.appointmentSet(market, updated);
    return orderSummary(market, updated, role, now);
  }

  /**
   * Kapıda ödeme kötüye kullanım sınırları (market ayarı): alıcının açık sipariş sayısı, son
   * dönemdeki ret sayısı; satıcının komisyon borcu.
   */
  private async assertCodAllowed(market: Market, buyerId: string, sellerId: string, now: Date) {
    const rules = getMarketConfig(market).cashOnDelivery;
    const db = this.databases.db(market);
    const open = await db.order.count({
      where: { buyerId, fulfillment: 'CASH_ON_DELIVERY', status: { in: COD_OPEN } },
    });
    if (open >= rules.maxOpenPerBuyer) throw conflict('payment.errors.codLimit');
    const since = new Date(now.getTime() - rules.refusalWindowDays * 86_400_000);
    const refused = await db.order.count({
      where: { buyerId, fulfillment: 'CASH_ON_DELIVERY', codRefusedAt: { gte: since } },
    });
    if (refused >= rules.refusalLimit) throw conflict('payment.errors.codBlocked');
    const balance = await ledger.balance(db, account.sellerAvailable(sellerId));
    if (balance < -BigInt(rules.sellerDebtLimitMinor)) {
      throw conflict('payment.errors.codUnavailable');
    }
  }

  // --- Elden teslim kodu (QR/PIN, ADR-0033) ------------------------------------------------

  /**
   * Satıcının buluşmada gösterdiği tek kullanımlık kod. Kod saklanmaz: sipariş ve kod sürümünden
   * HMAC ile türetilir; yeni kod sürümü artırır.
   */
  async handoverCode(auth: AuthUser, publicId: string) {
    const { order } = await this.handoverOrder(auth, publicId, 'seller');
    const pin = this.pin(auth.market, order);
    const max = getMarketConfig(auth.market).payments.handover.maxAttempts;
    return {
      pin,
      qr: `${HANDOVER_QR_PREFIX}${publicId}:${pin}`,
      attemptsLeft: Math.max(0, max - order.handoverAttempts),
    };
  }

  async rotateHandoverCode(auth: AuthUser, publicId: string) {
    const { order } = await this.handoverOrder(auth, publicId, 'seller');
    await this.databases.db(auth.market).order.updateMany({
      where: { id: order.id, status: 'PAID', handoverVersion: order.handoverVersion },
      data: { handoverVersion: { increment: 1 }, handoverAttempts: 0 },
    });
    return this.handoverCode(auth, publicId);
  }

  /**
   * Alıcı satıcının kodunu okutur veya yazar: doğruysa teslim tamamlanır ve para satıcıya geçer.
   * Yanlış deneme sayılır; sınır aşılınca kod kilitlenir, satıcı yeni kod üretir.
   */
  async handover(
    auth: AuthUser,
    publicId: string,
    code: string,
    meta: RequestMeta,
    now = new Date(),
  ) {
    const { order } = await this.handoverOrder(auth, publicId, 'buyer');
    const max = getMarketConfig(auth.market).payments.handover.maxAttempts;
    if (order.handoverAttempts >= max) throw conflict('payment.errors.handoverLocked');
    const entered = code.startsWith(HANDOVER_QR_PREFIX) ? code.split(':').at(-1)! : code;
    const expected = this.pin(auth.market, order);
    const ok =
      entered.length === expected.length &&
      timingSafeEqual(Buffer.from(entered), Buffer.from(expected)) &&
      (!code.startsWith(HANDOVER_QR_PREFIX) ||
        code === `${HANDOVER_QR_PREFIX}${publicId}:${expected}`);
    if (!ok) {
      await this.databases.db(auth.market).order.updateMany({
        where: { id: order.id, handoverVersion: order.handoverVersion },
        data: { handoverAttempts: { increment: 1 } },
      });
      const left = Math.max(0, max - order.handoverAttempts - 1);
      throw new AppException('payment.errors.handoverInvalid', HttpStatus.UNPROCESSABLE_ENTITY, {
        values: { left },
      });
    }
    const { order: updated } = await this.transitions.apply(auth.market, order.id, 'handedOver', {
      actor: 'BUYER',
      actorId: auth.userId,
      meta,
      now,
      metadata: { handoverVersion: order.handoverVersion },
    });
    return orderSummary(auth.market, updated, 'buyer', now);
  }

  private async handoverOrder(auth: AuthUser, publicId: string, role: OrderRole) {
    const located = await this.locate(auth, publicId);
    if (located.role !== role) throw notFound();
    const { order } = located;
    if (order.fulfillment !== 'PICKUP' || order.status !== 'PAID') {
      throw conflict('payment.errors.invalidTransition');
    }
    return located;
  }

  private pin(market: Market, order: Order): string {
    const digest = Buffer.from(
      this.pii.hash(market, 'handover', `${order.id}:${order.handoverVersion}`),
      'base64url',
    );
    return String(digest.readUInt32BE(0) % 1_000_000).padStart(6, '0');
  }

  /** Siparişi tarafın gözünden bulur; taraf olmayan (veya ödenmemişte satıcı) 404 alır. */
  async locate(auth: AuthUser, publicId: string): Promise<{ order: Order; role: OrderRole }> {
    const decoded = decodeId(publicId);
    if (!decoded || decoded.market !== auth.market) throw notFound();
    const order = await this.databases
      .db(auth.market)
      .order.findUnique({ where: { id: decoded.uuid } });
    if (!order) throw notFound();
    if (order.buyerId === auth.userId) return { order, role: 'buyer' };
    if (order.sellerId === auth.userId && sellerCanSee(order)) {
      return { order, role: 'seller' };
    }
    throw notFound();
  }

  /** Koşulların verisi; `prepare` aynı bağlamla istendiği kadar çağrılır. */
  async loadContext(
    buyer: OrderBuyer,
    listingIds: readonly string[],
    now = new Date(),
  ): Promise<OrderContext> {
    const db = this.databases.db(buyer.market);
    const rows = await db.listing.findMany({
      where: { id: { in: [...new Set(listingIds)] } },
      include: { category: { select: { listingType: true } } },
    });
    const sellers = [...new Set(rows.map((row) => row.sellerId))];
    const digital = rows.filter((row) => row.delivery.includes('DIGITAL')).map((row) => row.id);
    const optioned = rows.filter((row) => row.hasVariants).map((row) => row.id);
    const pair = { market: buyer.market, id: buyer.userId };
    const [blocks, refs, away, codes, variants] = await Promise.all([
      pair.id === null || sellers.length === 0
        ? []
        : db.userBlock.findMany({
            where: {
              OR: [
                { blockerId: { in: sellers }, blockedMarket: pair.market, blockedId: pair.id },
                { blockerId: pair.id, blockedMarket: pair.market, blockedId: { in: sellers } },
              ],
            },
            select: { blockerId: true, blockedId: true },
          }),
      this.payments.sellerRefs(buyer.market, sellers),
      db.user.findMany({
        where: { id: { in: sellers }, awayUntil: { gt: now } },
        select: { id: true },
      }),
      digital.length === 0
        ? []
        : db.digitalCode.groupBy({
            by: ['listingId'],
            where: { listingId: { in: digital }, status: 'AVAILABLE' },
            _count: { _all: true },
          }),
      optioned.length === 0
        ? []
        : db.listingVariant.findMany({ where: { listingId: { in: optioned } } }),
    ]);
    return {
      listings: new Map(rows.map((row) => [row.id, row])),
      blockedSellers: new Set(
        blocks.map((b) => (b.blockerId === buyer.userId ? b.blockedId : b.blockerId)),
      ),
      readySellers: new Set(refs.keys()),
      awaySellers: new Set(away.map((seller) => seller.id)),
      codes: new Map(codes.map((row) => [row.listingId, row._count._all])),
      variants: new Map(variants.map((row) => [row.id, row])),
    };
  }

  /**
   * Sipariş koşulları: güvenli ödeme açık, ilan yayında ve fiyatlı, alıcı satıcı değil ve
   * engelli değil, teslim şekli ilanda var; teklif varsa alıcının kabul edilmiş teklifi.
   */
  async prepare(
    auth: OrderBuyer,
    input: QuoteInput,
    loaded?: OrderContext,
  ): Promise<PreparedOrder> {
    const market = auth.market;
    if (!safePaymentEnabled(this.env, market)) throw conflict('payment.errors.disabled');
    const db = this.databases.db(market);
    const context = loaded ?? (await this.loadContext(auth, [input.listingId]));
    const listing = context.listings.get(input.listingId);
    if (!listing || listing.status !== 'ACTIVE' || listing.priceMinor === null) {
      throw conflict('payment.errors.listingUnavailable');
    }
    if (listing.sellerId === auth.userId) throw conflict('payment.errors.ownListing');
    const variant = this.pickVariant(listing, input.variantId, context);
    if (!listing.safePayment) throw conflict('payment.errors.safePaymentOff');
    const config = getMarketConfig(market);
    const cod = input.fulfillment === 'CASH_ON_DELIVERY';
    const categoryKeys = await this.catalog.categoryKeys(market, listing.categoryId);
    // Kapora kategorilerinde (araç, emlak; Faz 8h) tam tutarlı güvenli ödeme kapalı: yalnızca
    // satıcının belirlediği kapora ödenir.
    const deposit = input.fulfillment === 'DEPOSIT';
    const depositOnly = isDepositCategory(config.deposit, categoryKeys);
    if (depositOnly && !deposit) throw conflict('payment.errors.depositOnly');
    // Kapıda ödeme kargolu teslimin bir türüdür: ilanda kargo seçili ve markette açık olmalı.
    const offered =
      input.fulfillment === 'DEPOSIT'
        ? depositOnly && listing.depositMinor !== null
        : input.fulfillment === 'CASH_ON_DELIVERY'
          ? config.cashOnDelivery.enabled && listing.delivery.includes('SHIPPING')
          : listing.delivery.includes(input.fulfillment);
    if (!offered) throw conflict('payment.errors.fulfillmentUnavailable');
    // Kapora tutarı ilanda sabittir: pazarlık edilen fiyat noterde/tapuda ödenir.
    if (deposit && input.offerId) throw validation([{ field: 'offerId', code: 'invalid_value' }]);
    if (deposit) await this.assertDepositBuyer(auth, config.deposit.buyerKycLevel);
    const quantity = input.quantity ?? 1;
    const digital =
      input.fulfillment === 'DIGITAL'
        ? this.digitalStock(market, listing, quantity, context, categoryKeys)
        : null;
    // Tatildeki satıcı gönderemez, teslim edemez; kodu kendiliğinden giden ilan satılır (ADR-0136).
    if (context.awaySellers.has(listing.sellerId) && digital?.delivery !== 'INSTANT') {
      throw conflict('payment.errors.sellerAway');
    }
    const stocked = !digital && listing.stock !== null;
    const stock = variant ? variant.stock : listing.stock;
    const unitMax = stocked ? config.stores.stock.maxQuantityPerOrder : 1;
    if (!digital && quantity > unitMax) {
      throw validation([{ field: 'quantity', code: stocked ? 'too_big' : 'invalid_value' }]);
    }
    if (stocked && stock! < quantity) throw outOfStock();
    const maxQuantity = digital?.maxQuantity ?? (stocked ? Math.min(unitMax, stock!) : unitMax);
    // Teklif tek adetin fiyatıdır.
    if (input.offerId && quantity !== 1) {
      throw validation([{ field: 'quantity', code: 'invalid_value' }]);
    }
    if (context.blockedSellers.has(listing.sellerId))
      throw conflict('payment.errors.listingUnavailable');

    let itemMinor = variantPrice(listing.priceMinor, variant);
    let offerId: string | null = null;
    if (input.offerId) {
      const decoded = decodeId(input.offerId);
      const offer =
        decoded?.market === market
          ? await db.offer.findUnique({ where: { id: decoded.uuid } })
          : null;
      const conversation = offer
        ? await db.conversation.findUnique({ where: { id: offer.conversationId } })
        : null;
      if (
        !offer ||
        !conversation ||
        offer.listingId !== listing.id ||
        offer.status !== 'ACCEPTED' ||
        // Takasın farkı fiyat değildir (ADR-0148).
        offer.swapTitle ||
        conversation.buyerMarket !== market ||
        conversation.buyerId !== auth.userId
      ) {
        throw conflict('payment.errors.offerUnavailable');
      }
      // Teklif ilanın fiyatı içindir; pahalı seçeneğin farkı üstüne eklenir (ADR-0152).
      itemMinor = variantPrice(offer.amountMinor, variant);
      offerId = offer.id;
    }

    const currency = listing.currency as Currency;
    const shipped = input.fulfillment === 'SHIPPING' || cod;
    const shippingMinor = shipped ? config.shipping.parcelPrices[listing.parcelSize] : 0;
    itemMinor *= BigInt(quantity);
    const payments = await this.fees.payments(market);
    const priced = (multiBuyMinor: number): PricedOrder => {
      const discounted: NonNullable<CouponTarget['discounted']> = (discount) =>
        quoteOrder(payments, {
          item: money(Number(itemMinor), currency),
          shipping: money(shippingMinor, currency),
          shippingPayer: listing.shippingPayer,
          categoryKeys,
          mediated: digital?.mediated ?? false,
          multiBuyMinor,
          discount,
        });
      return {
        quote: discounted({ source: 'STORE', amountMinor: 0 }),
        discounted: cod ? null : discounted,
      };
    };
    let amounts: PricedOrder;
    try {
      amounts = deposit
        ? {
            quote: quoteDeposit(config.deposit, money(Number(listing.depositMinor), currency)),
            discounted: null,
          }
        : priced(0);
    } catch (error) {
      if (error instanceof QuoteError) throw conflict('payment.errors.amountTooLow');
      throw error;
    }
    // Kapıda ödemede para kuruluştan geçmez: satıcının kuruluş kaydı gerekmez.
    const sellerReady = cod || context.readySellers.has(listing.sellerId);
    return {
      listing,
      variant,
      offerId,
      quantity,
      digital,
      stocked,
      maxQuantity,
      ...amounts,
      multiBuyId: null,
      multiBuyPriced: deposit || cod || offerId ? null : priced,
      categoryKeys,
      sellerReady,
    };
  }

  /** Seçenekli üründe alıcının seçtiği beden veya renk (ADR-0138); seçilmemişse satılmaz. */
  private pickVariant(
    listing: Listing,
    variantId: string | undefined,
    context: OrderContext,
  ): ListingVariant | null {
    if (!listing.hasVariants && !variantId) return null;
    if (!variantId) throw conflict('payment.errors.variantRequired');
    const variant = context.variants.get(variantId);
    if (variant?.listingId !== listing.id) throw conflict('payment.errors.variantUnavailable');
    return variant;
  }

  /** Kapora ödeyen alıcı kimliğini doğrulamış olmalı (yüksek tutar, ek KYC; Faz 8h). */
  private async assertDepositBuyer(auth: OrderBuyer, required: number): Promise<void> {
    const user = auth.userId
      ? await this.databases
          .db(auth.market)
          .user.findUnique({ where: { id: auth.userId }, select: { kycLevel: true } })
      : null;
    if (!user || user.kycLevel < required) {
      throw new AppException('kyc.errors.levelRequired', HttpStatus.FORBIDDEN, {
        values: { level: required },
      });
    }
  }

  /**
   * Dijital sipariş koşulları: adet market sınırında ve stokta. Anında teslimde stok
   * kullanılabilir kod sayısı (6b), elle teslimde satıcının girdiği sayaç (6c). Hesap satışı
   * 6d'de.
   */
  private digitalStock(
    market: Market,
    listing: ContextListing,
    quantity: number,
    context: OrderContext,
    categoryKeys: readonly string[],
  ): DigitalStock {
    const delivery = digitalDeliveryOf(listing.category.listingType, listing.attributes);
    if (!delivery) throw conflict('payment.errors.fulfillmentUnavailable');
    const digital = getMarketConfig(market).digital;
    // Hesap tektir: adet 1, ilan rezerve edilir; yasak listedeki oyunun hesabı satılamaz.
    const max = delivery === 'ACCOUNT' ? 1 : digital.maxQuantityPerOrder;
    if (quantity > max) throw validation([{ field: 'quantity', code: 'too_big' }]);
    if (accountSaleBanned(digital, listing.attributes, categoryKeys)) {
      throw conflict('digital.errors.gameBanned');
    }
    const available =
      delivery === 'INSTANT'
        ? (context.codes.get(listing.id) ?? 0)
        : delivery === 'ACCOUNT'
          ? 1
          : (listing.stock ?? 0);
    if (available < quantity) throw outOfStock();
    const mediated =
      delivery === 'ACCOUNT' &&
      (listing.attributes as Record<string, unknown> | null)?.mediation === 'mediated';
    return { delivery, available, maxQuantity: Math.min(max, available), mediated };
  }

  /** Teslim adresi doğrulaması: market adres modeli, telefon, posta kodu, teslim noktası. */
  /** Teslim veya iade adresini doğrular ve kayda hazır biçime getirir. */
  async resolveAddress(
    market: Market,
    input: AddressInput | undefined,
    cod = false,
  ): Promise<DeliveryAddress> {
    if (!input) throw validation([{ field: 'address', code: 'required' }]);
    const config = getMarketConfig(market);
    const issues: FieldIssue[] = [];
    const phone = normalizeMobile(input.phone, config.phoneRegion);
    if (!phone) issues.push({ field: 'address.phone', code: 'invalid_value' });
    if (input.kind === 'POINT') {
      const points = config.shipping.pointDelivery;
      const codCarriers = config.cashOnDelivery.carriers;
      if (
        !points.enabled ||
        !points.carriers.includes(input.carrier) ||
        (cod && !codCarriers.includes(input.carrier))
      ) {
        issues.push({ field: 'address.carrier', code: 'invalid_value' });
      }
      if (issues.length > 0) throw validation(issues);
      return {
        kind: 'POINT',
        fullName: input.fullName,
        phone: phone!,
        carrier: input.carrier,
        pointCode: input.pointCode,
      };
    }
    const place = await this.databases
      .db(market)
      .place.findUnique({ where: { id: input.placeId } });
    if (!place) issues.push({ field: 'address.placeId', code: 'invalid_value' });
    const { pattern, required } = config.shipping.postalCode;
    if (input.postalCode ? !new RegExp(pattern).test(input.postalCode) : required) {
      issues.push({
        field: 'address.postalCode',
        code: input.postalCode ? 'invalid_value' : 'required',
      });
    }
    if (issues.length > 0) throw validation(issues);
    return {
      kind: 'ADDRESS',
      fullName: input.fullName,
      phone: phone!,
      placeId: input.placeId,
      placeCode: place!.code,
      ...(input.neighborhood ? { neighborhood: input.neighborhood } : {}),
      line: input.line,
      ...(input.postalCode ? { postalCode: input.postalCode } : {}),
    };
  }

  /**
   * Alıcı ödemediği sepetten vazgeçer: ilanlar ve kodlar hemen serbest kalır. O anda ödenen veya
   * süresi dolan sipariş atlanır; açık kalan ödeme sayfası sonradan ödenirse para iade edilir.
   */
  async abandonGroup(
    auth: AuthUser,
    groupId: string,
    orders: readonly Pick<Order, 'id' | 'status'>[],
    meta: RequestMeta,
    now: Date,
  ): Promise<void> {
    const waiting = orders.filter((order) => order.status === 'PENDING_PAYMENT');
    await this.payments.assertNotCollected(
      auth.market,
      groupId,
      waiting.map((order) => order.id),
    );
    for (const order of waiting) {
      try {
        await this.transitions.apply(auth.market, order.id, 'paymentAbandoned', {
          actor: 'BUYER',
          actorId: auth.userId,
          meta,
          now,
        });
      } catch (error) {
        if (!(error instanceof AppException && error.getStatus() === HttpStatus.CONFLICT)) {
          throw error;
        }
      }
    }
  }

  /**
   * Alıcı ödemediği tek siparişten vazgeçer (giydirme d5): ilan, adet ve kod hemen serbest kalır.
   * Sepetin siparişi birlikte bırakılır (`/v1/checkouts/:id/cancel`).
   */
  async abandon(auth: AuthUser, publicId: string, meta: RequestMeta, now = new Date()) {
    const { order, role } = await this.locate(auth, publicId);
    if (role !== 'buyer') throw notFound();
    if (order.checkoutGroupId) throw conflict('payment.errors.cartOrder');
    if (order.status === 'PENDING_PAYMENT') {
      await this.payments.assertOrderNotCollected(auth.market, order.id);
    }
    const { order: updated } = await this.transitions.apply(
      auth.market,
      order.id,
      'paymentAbandoned',
      { actor: 'BUYER', actorId: auth.userId, meta, now },
    );
    return orderSummary(auth.market, updated, role, now);
  }

  /**
   * Kuruluş kaydı kapanan satıcının ödenmemiş siparişini gruptan ayırır (giydirme d5). Ayrılan
   * varsa ödeme sayfası açılmaz: tutar değişti, alıcı yeni toplamı görüp yeniden "öde" der.
   */
  private async separateUnavailableSellers(
    market: Market,
    group: CheckoutGroup,
    now: Date,
  ): Promise<void> {
    if (group.paymentDeadline <= now) return;
    const orders = await this.databases.db(market).order.findMany({
      where: { checkoutGroupId: group.id, status: 'PENDING_PAYMENT' },
      select: { id: true, sellerId: true },
    });
    const refs = await this.payments.sellerRefs(
      market,
      orders.map((order) => order.sellerId),
    );
    const closed = orders.filter((order) => !refs.has(order.sellerId));
    if (closed.length === 0) return;
    await this.payments.assertNotCollected(
      market,
      group.id,
      orders.map((order) => order.id),
    );
    for (const order of closed) {
      await this.transitions.apply(market, order.id, 'sellerUnavailable', { actor: 'SYSTEM', now });
    }
    throw conflict('payment.errors.cartSellerRemoved');
  }

  /** Sepetin ortak ödeme sayfasını açar. */
  async groupCheckout(
    market: Market,
    group: CheckoutGroup,
    locale: Locale,
    meta: RequestMeta,
    now: Date,
  ) {
    await this.separateUnavailableSellers(market, group, now);
    return this.payments.startGroupCheckout({
      market,
      group,
      ...(await this.payer(market, group.buyerId, meta)),
      locale,
      returnUrl: this.returnUrl(market, locale, 'checkoutGroup', group.id),
      now,
    });
  }

  private async checkout(
    market: Market,
    order: Order,
    locale: Locale,
    meta: RequestMeta,
    now: Date,
  ) {
    return this.payments.startCheckout({
      market,
      order,
      ...(await this.payer(market, order.buyerId, meta)),
      locale,
      returnUrl: this.returnUrl(market, locale, 'order', order.id),
      now,
    });
  }

  private async payer(market: Market, userId: string, meta: RequestMeta) {
    const user = await this.databases
      .db(market)
      .user.findUniqueOrThrow({ where: { id: userId }, select: { emailEnc: true } });
    return { buyer: { userId, email: this.pii.decrypt(market, user.emailEnc), ip: meta.ip } };
  }

  private returnUrl(market: Market, locale: Locale, page: 'order' | 'checkoutGroup', id: string) {
    const base = perMarket(this.env, 'APP_BASE_URL', market);
    return localizedUrl(base, locale, page, undefined, { id: encodeId(market, id) });
  }
}
