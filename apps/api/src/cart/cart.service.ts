import { getMarketConfig, isDepositCategory } from '@argus/config';
import { slugify, type MessageKey } from '@argus/i18n';
import { cartRef, decodeId, encodeId, parseCartRef, type Locale, type Market } from '@argus/types';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import {
  Prisma,
  type CheckoutGroup,
  type Listing,
  type Order,
} from '../generated/prisma/client.js';
import { CouponError } from '../coupons/coupon-apply.js';
import { CouponsService } from '../coupons/coupons.service.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { colorKey, colorPhotos, listingCovers } from '../listings/listing-covers.js';
import { MultiBuyService } from '../multi-buy/multi-buy.service.js';
import { addMinutes } from '../orders/deadlines.js';
import { assertIdempotencyKey, idempotent, requestHash } from '../orders/idempotency.js';
import { quoteView } from '../orders/order-view.js';
import {
  OrdersService,
  type OrderBuyer,
  type OrderContext,
  type PreparedOrder,
} from '../orders/orders.service.js';
import { StorageService } from '../storage/storage.service.js';
import { StoresService, VISIBLE_STATUSES } from '../stores/stores.service.js';
import { variantLabels } from '../variants/variant-labels.js';
import { variantPrice } from '../variants/variant-rules.js';
import { cartFulfillment, type CartFulfillment } from './cartable.js';
import type { CartCheckoutInput, GuestCartInput } from './cart.schemas.js';
import { checkoutView, pendingTotal } from './checkout-view.js';

const CART_FULL = 'payment.errors.cartFull' satisfies MessageKey;

type CartListing = Listing & { category: { listingType: string } };

interface CartRow {
  readonly listing: CartListing;
  /** Seçilen beden veya renk (ADR-0138); seçeneksiz üründe boş metin. */
  readonly variantId: string;
  readonly quantity: number;
  readonly addedPriceMinor: bigint;
}

interface CartStore {
  readonly userId: string;
  readonly slug: string;
  readonly name: string;
  readonly logoKey: string | null;
}

/** Denetlenmiş sepet satırı: ya hazır taslak koşulları ya da alınamama nedeni. */
type CheckedLine = { readonly row: CartRow; readonly maxQuantity: number } & (
  | {
      readonly fulfillment: CartFulfillment;
      readonly store: CartStore;
      readonly prepared: PreparedOrder;
      readonly reason: null;
    }
  | { readonly reason: MessageKey }
);
type ReadyLine = Extract<CheckedLine, { reason: null }>;

const conflict = (key: MessageKey, values?: Record<string, number>) =>
  new AppException(key, HttpStatus.CONFLICT, values ? { values } : {});
const notFound = () => new AppException('payment.errors.orderNotFound', HttpStatus.NOT_FOUND);
const rowRef = (row: CartRow) => cartRef({ listingId: row.listing.id, variantId: row.variantId });
const isReady = (line: CheckedLine): line is ReadyLine => line.reason === null;
/** Alınabilir satırlara sırayla indirimli koşulları koyar; diğerleri değişmez. */
const withPrepared = (
  lines: readonly CheckedLine[],
  prepared: readonly PreparedOrder[],
): CheckedLine[] => {
  const next = prepared.values();
  return lines.map((line) => (isReady(line) ? { ...line, prepared: next.next().value! } : line));
};
const isConflict = (error: unknown): error is AppException =>
  error instanceof AppException && error.getStatus() === HttpStatus.CONFLICT;

/**
 * Sepet (giydirme d2, ADR-0100). Yalnızca mağaza ürünleri; satın alma koşullarının tek kaynağı
 * `OrdersService.prepare`: sepet her satırı "Hemen Al" ile aynı kurallardan geçirir. Satır ödeme
 * başarılı olunca silinir; ödeme beklerken "ödeme bekliyor" altında görünür.
 */
@Injectable()
export class CartService {
  private readonly logger = new Logger(CartService.name);

  constructor(
    private readonly databases: DatabaseRouter,
    private readonly orders: OrdersService,
    private readonly catalog: CatalogService,
    private readonly stores: StoresService,
    private readonly storage: StorageService,
    private readonly coupons: CouponsService,
    private readonly multiBuys: MultiBuyService,
  ) {}

  /**
   * Üst şeritteki sayaç ve ilan sayfasındaki "sepette" bilgisi. `refs` satır kimlikleridir: aynı
   * ürünün iki bedeni iki satırdır.
   */
  async count(auth: AuthUser): Promise<{ count: number; listingIds: string[]; refs: string[] }> {
    const rows = await this.databases.db(auth.market).cartItem.findMany({
      where: { userId: auth.userId },
      select: { listingId: true, variantId: true },
    });
    return {
      count: rows.length,
      listingIds: [...new Set(rows.map((row) => row.listingId))],
      refs: rows.map(cartRef),
    };
  }

  /**
   * "Sepete Ekle": seçilen adedi sepettekinin üstüne ekler, alınabilir en çok adette durur. Eski
   * bir sekmeden ekleme sepetteki adedi düşürmez (giydirme d5).
   */
  async add(auth: AuthUser, ref: string, quantity: number, now = new Date()) {
    const { listing, prepared } = await this.eligible(auth, ref, quantity, now);
    const written = await this.write(auth, listing, prepared.variant, (current) =>
      Math.min(current + quantity, prepared.maxQuantity),
    );
    const { count } = await this.count(auth);
    return { count, quantity: written };
  }

  /** Sepet sayfasında seçilen adedi yazar. */
  async put(auth: AuthUser, ref: string, quantity: number, now = new Date()): Promise<void> {
    const { listing, prepared } = await this.eligible(auth, ref, quantity, now);
    await this.write(auth, listing, prepared.variant, () => quantity);
  }

  /** Ürün bu adetle sepete girebilir mi; giremiyorsa nedeniyle hata. */
  private async eligible(auth: AuthUser, ref: string, quantity: number, now: Date) {
    const target = parseCartRef(ref);
    if (!target) throw new AppException('common.errors.validation', HttpStatus.BAD_REQUEST);
    const { listingId, variantId } = target;
    const context = await this.orders.loadContext(auth, [listingId]);
    const listing = context.listings.get(listingId);
    if (!listing || listing.status !== 'ACTIVE' || listing.priceMinor === null) {
      throw conflict('payment.errors.listingUnavailable');
    }
    if (listing.sellerId === auth.userId) throw conflict('payment.errors.ownListing');
    const stores = await this.activeStores(auth.market, [listing.sellerId], now);
    const fulfillment = await this.fulfillment(auth.market, listing);
    if (!stores.has(listing.sellerId) || !fulfillment) {
      throw conflict('payment.errors.cartNotEligible');
    }
    const prepared = await this.orders.prepare(
      auth,
      { listingId, variantId, fulfillment, quantity },
      context,
    );
    if (!prepared.sellerReady) throw conflict('payment.errors.sellerNotReady');
    return { listing, prepared };
  }

  /**
   * Satırı yazar, yazılan adedi döner. Eklendiği fiyat ilk eklemede yazılır; sepet doluysa yeni
   * ürün girmez. Kullanıcı satırı kilitlenir: aynı anda gelen iki ekleme birbirini ezmez.
   */
  private async write(
    auth: AuthUser,
    listing: Listing,
    variant: PreparedOrder['variant'],
    next: (current: number) => number,
  ): Promise<number> {
    const key = { userId: auth.userId, listingId: listing.id, variantId: variant?.id ?? '' };
    const max = getMarketConfig(auth.market).payments.cart.maxItems;
    return this.databases.db(auth.market).$transaction(async (tx) => {
      await tx.$queryRaw(
        Prisma.sql`SELECT "id" FROM "User" WHERE "id" = ${auth.userId}::uuid FOR NO KEY UPDATE`,
      );
      const current = await tx.cartItem.findUnique({
        where: { userId_listingId_variantId: key },
        select: { quantity: true },
      });
      if (!current && (await tx.cartItem.count({ where: { userId: auth.userId } })) >= max) {
        throw conflict(CART_FULL, { max });
      }
      const quantity = next(current?.quantity ?? 0);
      await tx.cartItem.upsert({
        where: { userId_listingId_variantId: key },
        create: { ...key, quantity, addedPriceMinor: variantPrice(listing.priceMinor!, variant) },
        update: { quantity },
      });
      return quantity;
    });
  }

  async remove(auth: AuthUser, ref: string): Promise<void> {
    const target = parseCartRef(ref);
    if (!target) return;
    const { listingId, variantId = '' } = target;
    await this.databases
      .db(auth.market)
      .cartItem.deleteMany({ where: { userId: auth.userId, listingId, variantId } });
  }

  /** Sepet: mağazaya göre gruplu satırlar, alınamayanlar, ödeme bekleyenler ve toplam. */
  async view(auth: AuthUser, locale: Locale, coupon?: string, now = new Date()) {
    const { rows, pending } = await this.load(auth);
    return this.render(
      auth,
      locale,
      rows,
      pending,
      now,
      undefined,
      coupon ? { auth, code: coupon } : null,
    );
  }

  /**
   * Girişsiz sepet (giydirme d5): satırlar ziyaretçinin çerezinden veya cihazından gelir, sunucuda
   * saklanmaz. Yayında olmayan ilanın adı ve fiyatı söylenmez, yalnızca kimliği döner: istemci onu
   * kendi kaydından siler.
   */
  async preview(market: Market, locale: Locale, items: GuestCartInput['items'], now = new Date()) {
    this.assertSize(market, items);
    const buyer = { market, userId: null };
    const context = await this.orders.loadContext(
      buyer,
      items.map((item) => item.listingId),
    );
    const wanted = new Map(items.map((item) => [cartRef(item), item]));
    const rows = [...wanted.values()].flatMap(({ listingId, variantId = '', quantity }) => {
      const listing = context.listings.get(listingId);
      // Satıcının kaldırdığı seçenek de satıştan kalkmış üründür.
      const gone = variantId !== '' && !context.variants.has(variantId);
      return listing?.status === 'ACTIVE' && listing.priceMinor !== null && !gone
        ? [
            {
              listing,
              variantId,
              quantity,
              addedPriceMinor: variantPrice(listing.priceMinor, context.variants.get(variantId)),
            },
          ]
        : [];
    });
    const kept = new Set(rows.map(rowRef));
    return {
      ...(await this.render(buyer, locale, rows, [], now, context)),
      dropped: [...wanted.keys()].filter((ref) => !kept.has(ref)),
    };
  }

  /**
   * Girişsiz sepeti hesabınkine katar. Ürün iki yerde de varsa adetler toplanmaz, büyük olan
   * kalır: istek tekrarlansa da sonuç aynıdır. Alınamayan ürün atlanır, girişi durdurmaz. Sepet
   * dolduğu için giremeyen ürün hâlâ satıştadır: `full` ile ayrı döner, istemci onu saklar.
   */
  async merge(auth: AuthUser, items: GuestCartInput['items'], now = new Date()) {
    this.assertSize(auth.market, items);
    const merged: string[] = [];
    const full: string[] = [];
    let skipped = 0;
    for (const item of items) {
      const ref = cartRef(item);
      try {
        const { listing, prepared } = await this.eligible(auth, ref, 1, now);
        await this.write(auth, listing, prepared.variant, (current) =>
          Math.min(Math.max(current, item.quantity), prepared.maxQuantity),
        );
        merged.push(ref);
      } catch (error) {
        if (!(error instanceof AppException)) throw error;
        if (error.key === CART_FULL) full.push(ref);
        else skipped += 1;
      }
    }
    return { count: (await this.count(auth)).count, merged, skipped, full };
  }

  private assertSize(market: Market, items: GuestCartInput['items']): void {
    if (items.length > getMarketConfig(market).payments.cart.maxItems) {
      throw new AppException('common.errors.validation', HttpStatus.BAD_REQUEST);
    }
  }

  private async render(
    buyer: OrderBuyer,
    locale: Locale,
    rows: readonly CartRow[],
    pending: Awaited<ReturnType<CartService['load']>>['pending'],
    now: Date,
    context?: OrderContext,
    /** Kupon hesap ister: girişsiz önizlemede yoktur. */
    coupon: { readonly auth: AuthUser; readonly code: string } | null = null,
  ) {
    const market = buyer.market;
    const config = getMarketConfig(market);
    const loaded = context ?? (await this.context(buyer, rows));
    const { lines: checked, offers } = await this.check(buyer, rows, now, loaded);
    const variants = await variantLabels(
      this.catalog,
      market,
      locale,
      rows.flatMap((row) => loaded.variants.get(row.variantId) ?? []),
    );
    const outcome = coupon
      ? await this.orders.previewCoupon(
          coupon.auth,
          checked.filter(isReady).map((line) => line.prepared),
          coupon.code,
          now,
        )
      : null;
    const lines = outcome ? withPrepared(checked, outcome.lines) : checked;
    const db = this.databases.db(market);
    const [covers, byColor] = await Promise.all([
      listingCovers(
        db,
        this.storage,
        rows.map((row) => row.listing.id),
      ),
      colorPhotos(
        db,
        this.storage,
        rows.flatMap((row) => (row.variantId ? row.listing.id : [])),
      ),
    ]);
    const ready = lines.filter(isReady);
    const groups = new Map<string, ReadyLine[]>();
    for (const line of ready) {
      groups.set(line.store.userId, [...(groups.get(line.store.userId) ?? []), line]);
    }
    const coupons = await this.coupons.listed(market, [...groups.keys()], now);
    const multiBuys = await this.multiBuys.progressViews(
      market,
      locale,
      offers.rules,
      offers.progress,
    );
    const storeOf = new Map(offers.rules.map((rule) => [rule.id, rule.storeUserId]));
    const lineView = (line: CheckedLine) => {
      const { listing, variantId } = line.row;
      const variant = loaded.variants.get(variantId);
      const photo = variant && byColor.get(colorKey(listing.id, variant.color));
      return this.lineView(line, {
        variant,
        label: variants.get(variantId) ?? null,
        // Seçilen rengin fotoğrafı varsa kapak odur (ADR-0152).
        cover: photo?.thumb ?? covers.get(listing.id) ?? null,
      });
    };
    const sum = (pick: (line: ReadyLine) => number) => ({
      amountMinor: ready.reduce((total, line) => total + pick(line), 0),
      currency: config.currency,
    });
    return {
      count: rows.length + pending.reduce((total, p) => total + p.orders.length, 0),
      maxItems: config.payments.cart.maxItems,
      stores: await Promise.all(
        [...groups.values()].map(async (items) => {
          const { store } = items[0]!;
          return {
            slug: store.slug,
            name: store.name,
            logoUrl: await this.stores.logoUrl(store),
            coupons: coupons.get(store.userId) ?? [],
            multiBuys: multiBuys.filter(({ id }) => storeOf.get(id) === store.userId),
            items: items.map(lineView),
          };
        }),
      ),
      unavailable: lines.filter((line) => !isReady(line)).map(lineView),
      pending: pending.map(({ group, orders }) => ({
        id: encodeId(market, group.id),
        total: { amountMinor: Number(pendingTotal(orders)), currency: group.currency },
        deadline: group.paymentDeadline.toISOString(),
        count: orders.length,
      })),
      totals: {
        // İndirimsiz ürün toplamı; indirimler ayrı satırlarda.
        items: sum(
          ({ prepared: { quote } }) =>
            quote.item.amountMinor + quote.discount.amountMinor + quote.multiBuy.amountMinor,
        ),
        multiBuy: sum((line) => line.prepared.quote.multiBuy.amountMinor),
        discount: sum((line) => line.prepared.quote.discount.amountMinor),
        // Kargoyu satıcı ödüyorsa alıcının toplamına girmez.
        shipping: sum(({ prepared: { quote } }) =>
          quote.shippingPayer === 'BUYER' ? quote.shipping.amountMinor : 0,
        ),
        serviceFee: sum((line) => line.prepared.quote.buyerServiceFee.amountMinor),
        total: sum((line) => line.prepared.quote.buyerTotal.amountMinor),
      },
      coupon: outcome?.coupon ?? null,
      needsAddress: ready.some((line) => line.fulfillment === 'SHIPPING'),
      pointDelivery: config.shipping.pointDelivery,
      postalCode: config.shipping.postalCode,
    };
  }

  /**
   * Sepeti tek ödemeyle siparişe çevirir: her ürün ayrı sipariş, hepsi tek işlemde. Alıcının
   * gördüğü toplam değiştiyse (fiyat, stok, mağaza) hiçbir şey ayrılmaz ve 409 döner.
   */
  async checkout(
    auth: AuthUser,
    locale: Locale,
    meta: RequestMeta,
    key: string | undefined,
    input: CartCheckoutInput,
    now = new Date(),
  ) {
    assertIdempotencyKey(key);
    const market = auth.market;
    const db = this.databases.db(market);
    return idempotent(db, `cart.checkout:${auth.userId}`, key, requestHash(input), async () => {
      const { rows } = await this.load(auth);
      const ready = (await this.check(auth, rows, now)).lines.filter(isReady);
      if (ready.length === 0) throw conflict('payment.errors.cartEmpty');
      const { lines: priced, use } = await this.orders.applyCoupon(
        auth,
        ready.map((line) => line.prepared),
        input.coupon,
        now,
      );
      const lines = withPrepared(ready, priced).filter(isReady);
      const total = lines.reduce((s, line) => s + line.prepared.quote.buyerTotal.amountMinor, 0);
      if (total !== input.expectedTotalMinor) throw conflict('payment.errors.cartChanged');

      let placed: { orders: Order[]; group: CheckoutGroup | null };
      try {
        const drafts = await Promise.all(
          lines.map((line) =>
            this.orders.draft(
              auth,
              {
                listingId: line.row.listing.id,
                ...(line.row.variantId ? { variantId: line.row.variantId } : {}),
                fulfillment: line.fulfillment,
                quantity: line.row.quantity,
                ...(line.fulfillment === 'SHIPPING' ? { address: input.address } : {}),
              },
              meta,
              now,
              line.prepared,
              { orders: lines.length, totalMinor: BigInt(total) },
            ),
          ),
        );
        const { currency, payments } = getMarketConfig(market);
        placed = await this.orders.place(market, auth.userId, drafts, now, {
          checkoutGroup: {
            currency,
            totalMinor: BigInt(total),
            paymentDeadline: addMinutes(now, payments.timers.paymentMinutes),
          },
          coupon: use,
        });
      } catch (error) {
        // Kuponun son hakkı bu arada gitti: alıcı nedenini görür, sepeti değişmemiştir.
        if (error instanceof CouponError) throw error;
        // Denetimle yazım arasında bir ürün gitti: alıcı güncel sepeti görür.
        if (isConflict(error)) throw conflict('payment.errors.cartChanged');
        throw error;
      }
      const group = placed.group!;
      let session: { redirectUrl: string } | null = null;
      try {
        session = await this.orders.groupCheckout(market, group, locale, meta, now);
      } catch (error) {
        this.logger.warn(`Sepet ödeme sayfası açılamadı (${group.id}): ${String(error)}`);
      }
      return {
        group: checkoutView(market, group, placed.orders, [], now),
        checkout: session ? { redirectUrl: session.redirectUrl } : null,
      };
    });
  }

  async group(auth: AuthUser, publicId: string, now = new Date()) {
    const { group, orders, attempts } = await this.locate(auth, publicId);
    return checkoutView(auth.market, group, orders, attempts, now);
  }

  /** Ödenmemiş grubun ödeme sayfasını yeniden açar (ör. kart reddinden sonra). */
  async pay(auth: AuthUser, locale: Locale, meta: RequestMeta, publicId: string, now = new Date()) {
    const { group } = await this.locate(auth, publicId);
    const { redirectUrl } = await this.orders.groupCheckout(auth.market, group, locale, meta, now);
    return { redirectUrl };
  }

  /** Ödenmemiş siparişlerden vazgeçer; ürünler sepete döner. Tekrarı zararsızdır. */
  async cancel(auth: AuthUser, meta: RequestMeta, publicId: string, now = new Date()) {
    const { group, orders } = await this.locate(auth, publicId);
    await this.orders.abandonGroup(auth, group.id, orders, meta, now);
    return this.group(auth, publicId, now);
  }

  private async locate(auth: AuthUser, publicId: string) {
    const decoded = decodeId(publicId);
    if (!decoded || decoded.market !== auth.market) throw notFound();
    const found = await this.databases.db(auth.market).checkoutGroup.findUnique({
      where: { id: decoded.uuid },
      include: {
        orders: { orderBy: { id: 'asc' } },
        payments: {
          orderBy: { id: 'desc' },
          select: {
            status: true,
            payments: { select: { orderId: true, amountMinor: true, late: true } },
          },
        },
      },
    });
    if (!found || found.buyerId !== auth.userId) throw notFound();
    const { orders, payments, ...group } = found;
    return { group, orders, attempts: payments };
  }

  /** Sepet satırları; ödeme bekleyen gruptaki ürünler ayrılır (yeniden ödenemez). */
  private async load(auth: AuthUser) {
    const db = this.databases.db(auth.market);
    const [rows, groups] = await Promise.all([
      db.cartItem.findMany({
        where: { userId: auth.userId },
        orderBy: [{ createdAt: 'asc' }, { listingId: 'asc' }, { variantId: 'asc' }],
        include: { listing: { include: { category: { select: { listingType: true } } } } },
      }),
      db.checkoutGroup.findMany({
        where: { buyerId: auth.userId, orders: { some: { status: 'PENDING_PAYMENT' } } },
        orderBy: { id: 'desc' },
        include: { orders: { where: { status: 'PENDING_PAYMENT' } } },
      }),
    ]);
    const waiting = new Set(groups.flatMap((g) => g.orders.map(cartRef)));
    return {
      rows: rows.filter((row) => !waiting.has(cartRef(row))),
      pending: groups.map(({ orders, ...group }) => ({ group, orders })),
    };
  }

  /** Satırların denetimi ve mağazaların çoklu alım kampanyaları (ADR-0144). */
  private async check(
    buyer: OrderBuyer,
    rows: readonly CartRow[],
    now: Date,
    loaded?: OrderContext,
  ) {
    const [stores, context] = await Promise.all([
      this.activeStores(
        buyer.market,
        rows.map((row) => row.listing.sellerId),
        now,
      ),
      loaded ?? this.context(buyer, rows),
    ]);
    const checked = await Promise.all(
      rows.map((row) => this.checkLine(buyer, row, stores, context)),
    );
    const offers = await this.orders.applyMultiBuys(
      buyer.market,
      checked.filter(isReady).map((line) => line.prepared),
      now,
    );
    return { lines: withPrepared(checked, offers.lines), offers };
  }

  private context(buyer: OrderBuyer, rows: readonly CartRow[]): Promise<OrderContext> {
    return this.orders.loadContext(
      buyer,
      rows.map((row) => row.listing.id),
    );
  }

  private async checkLine(
    auth: OrderBuyer,
    row: CartRow,
    stores: ReadonlyMap<string, CartStore>,
    context: OrderContext,
  ): Promise<CheckedLine> {
    const { listing, quantity, variantId } = row;
    const unavailable = (reason: MessageKey, maxQuantity = 0) => ({ row, reason, maxQuantity });
    if (listing.status !== 'ACTIVE') return unavailable('payment.errors.listingUnavailable');
    const store = stores.get(listing.sellerId);
    const fulfillment = await this.fulfillment(auth.market, listing);
    if (!store || !fulfillment) return unavailable('payment.errors.cartNotEligible');
    const prepare = (count: number) =>
      this.orders.prepare(
        auth,
        {
          listingId: listing.id,
          ...(variantId ? { variantId } : {}),
          fulfillment,
          quantity: count,
        },
        context,
      );
    try {
      const prepared = await prepare(quantity);
      if (!prepared.sellerReady) return unavailable('payment.errors.sellerNotReady');
      const { maxQuantity } = prepared;
      return { row, fulfillment, store, prepared, maxQuantity, reason: null };
    } catch (error) {
      if (!(error instanceof AppException)) throw error;
      // Stok azaldıysa alıcı adedi düşürebilir: kalan adet söylenir.
      const left = quantity > 1 ? await prepare(1).catch(() => null) : null;
      return unavailable(error.key, left?.maxQuantity ?? 0);
    }
  }

  private lineView(
    line: CheckedLine,
    {
      variant,
      label,
      cover,
    }: {
      readonly variant: PreparedOrder['variant'] | undefined;
      readonly label: string | null;
      readonly cover: string | null;
    },
  ) {
    const { listing, quantity, addedPriceMinor } = line.row;
    const price = (minor: bigint) => ({ amountMinor: Number(minor), currency: listing.currency });
    return {
      ref: rowRef(line.row),
      listingId: listing.id,
      /** Seçilen beden ve renk ("M, Siyah"); seçeneksiz üründe null. */
      variant: label,
      slug: slugify(listing.title),
      title: listing.title,
      cover,
      quantity,
      maxQuantity: line.maxQuantity,
      fulfillment: isReady(line) ? line.fulfillment : null,
      price: listing.priceMinor === null ? null : price(variantPrice(listing.priceMinor, variant)),
      addedPrice: price(addedPriceMinor),
      amounts: isReady(line) ? quoteView(line.prepared.quote) : null,
      reason: line.reason,
    };
  }

  private async fulfillment(market: Market, listing: CartListing) {
    const keys = await this.catalog.categoryKeys(market, listing.categoryId);
    const deposit = isDepositCategory(getMarketConfig(market).deposit, keys);
    return cartFulfillment(listing, listing.category.listingType, deposit);
  }

  private async activeStores(
    market: Market,
    sellerIds: readonly string[],
    now: Date,
  ): Promise<ReadonlyMap<string, CartStore>> {
    const rows = await this.databases.db(market).store.findMany({
      where: {
        userId: { in: [...new Set(sellerIds)] },
        user: {
          status: { in: VISIBLE_STATUSES },
          storeSubscriptions: { some: { cancelledAt: null, endsAt: { gt: now } } },
        },
      },
      select: { userId: true, slug: true, name: true, logoKey: true },
    });
    return new Map(rows.map((row) => [row.userId, row]));
  }
}
