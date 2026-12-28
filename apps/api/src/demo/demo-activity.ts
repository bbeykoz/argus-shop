import { quoteOrder, type PaymentsConfig } from '@argus/config';
import { money, type Currency, type Market } from '@argus/types';
import { seededRandom } from '../bench/bench-generator.js';
import { stableId } from '../catalog/seed/stable-id.js';
import type {
  DigitalDelivery,
  Fulfillment,
  OrderActor,
  OrderStatus,
  Prisma,
} from '../generated/prisma/client.js';
import type { Database } from '../infra/database-router.js';
import { accountCode } from '../ledger/ledger.js';
import {
  holdLines,
  releaseLines,
  type OrderEvent,
  type OrderMoney,
} from '../orders/order-machine.js';
import { toneOf, type DemoLocale } from './demo-content.js';
import { QUESTION_TEXTS, REPLY_TEXTS, REVIEW_TEXTS, type Mood } from './demo-voices.js';
import { inChunks } from './in-chunks.js';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** Siparişler en çok bu kadar eskiye gider (teslim süresi istatistiğinin penceresi 30 gün). */
const WINDOW = 28 * DAY;
const BATCH = 100;

export interface ActivityListing {
  readonly id: string;
  readonly sellerId: string;
  readonly categoryKey: string;
  readonly title: string;
  readonly priceMinor: bigint;
  /** Favoriye eklendiği andaki fiyat: fiyatı düşen ilanda eski fiyat. */
  readonly savedPriceMinor: bigint;
  readonly delivery: DigitalDelivery | null;
  /** Stok sayacı olan mağaza ürünü: satılınca yayında kalır. */
  readonly stocked: boolean;
  readonly publishedAt: Date;
}

interface DemoOrderEvent {
  readonly event: OrderEvent;
  readonly from: OrderStatus;
  readonly to: OrderStatus;
  readonly actor: OrderActor;
  readonly actorId: string | null;
  readonly createdAt: Date;
}

export interface DemoOrder extends OrderMoney {
  readonly id: string;
  readonly listingId: string;
  readonly listingTitle: string;
  readonly buyerId: string;
  readonly fulfillment: Fulfillment;
  readonly digitalDelivery: DigitalDelivery | null;
  readonly quantity: number;
  readonly itemMinor: bigint;
  readonly createdAt: Date;
  readonly paidAt: Date;
  readonly shippedAt: Date | null;
  readonly deliveredAt: Date;
  readonly completedAt: Date;
  readonly events: readonly DemoOrderEvent[];
}

interface DemoReview {
  readonly id: string;
  readonly orderId: string;
  readonly sellerId: string;
  readonly buyerId: string;
  readonly rating: number;
  readonly comment: string | null;
  readonly reply: string | null;
  readonly repliedAt: Date | null;
  readonly createdAt: Date;
}

interface DemoQuestion {
  readonly id: string;
  readonly listingId: string;
  readonly askerId: string;
  readonly text: string;
  readonly answer: string | null;
  readonly answeredAt: Date | null;
  readonly createdAt: Date;
}

export interface DemoActivity {
  readonly orders: readonly DemoOrder[];
  readonly reviews: readonly DemoReview[];
  readonly questions: readonly DemoQuestion[];
  readonly favorites: readonly {
    readonly userId: string;
    readonly listingId: string;
    readonly priceAtSave: bigint;
    readonly createdAt: Date;
  }[];
  readonly follows: readonly {
    readonly userId: string;
    readonly storeUserId: string;
    readonly createdAt: Date;
  }[];
  readonly sellerFollows: readonly {
    readonly userId: string;
    readonly sellerId: string;
    readonly createdAt: Date;
  }[];
}

export interface ActivityOptions {
  readonly market: Market;
  readonly currency: Currency;
  readonly locale: DemoLocale;
  readonly payments: PaymentsConfig;
  /** Kargolu siparişte alıcının ödediği kargo ücreti. */
  readonly parcelMinor: number;
  readonly listings: readonly ActivityListing[];
  /** Takip edilebilen mağazalar (sahibinin kimliği). */
  readonly stores: readonly string[];
  /** Mağazası olmayan, takip edilebilen satıcılar. */
  readonly sellers: readonly string[];
  /** Alışveriş yapan, soru soran, favorileyen hesaplar. */
  readonly people: readonly string[];
  readonly now: Date;
}

/** Kimliğe bağlı rastgelelik: bir ilanın eklenmesi veya silinmesi ötekilerin kaydını değiştirmez. */
function dice(id: string) {
  const random = seededRandom(Number.parseInt(id.slice(0, 8), 16));
  return {
    random,
    between: (min: number, max: number) => Math.round(min + random() * (max - min)),
    pick: <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!,
    /** İki an arasında bir zaman. */
    moment: (from: number, to: number) => new Date(Math.round(from + random() * (to - from))),
  };
}

const moodOf = (rating: number): Mood => (rating >= 4 ? 'good' : rating === 3 ? 'mixed' : 'bad');
const ratingOf = (value: number) =>
  value < 0.68 ? 5 : value < 0.9 ? 4 : value < 0.96 ? 3 : value < 0.985 ? 2 : 1;

/** `fashion.shoes.sneakers`: kökten yaprağa kategori anahtarları (ücret kuralı için). */
const chainOf = (key: string) =>
  key.split('.').map((_, i, parts) => parts.slice(0, i + 1).join('.'));

/**
 * Örnek ilanların çevresindeki hareket (giydirme son2): tamamlanmış siparişler, yorumlar, sorular,
 * favoriler ve takipler. Tek parça ilan satılmış görünmez: yalnızca stoklu ürünler, kodlar ve elle
 * teslim edilen dijital ürünler satılır. Kimlikler ilandan türetilir; aynı girdi aynı kaydı verir.
 */
export function createDemoActivity(options: ActivityOptions): DemoActivity {
  const { market, listings, people, stores, sellers } = options;
  const now = options.now.getTime();
  const orders: DemoOrder[] = [];
  const reviews: DemoReview[] = [];
  const questions: DemoQuestion[] = [];
  const favorites: DemoActivity['favorites'][number][] = [];

  for (const listing of listings) {
    const { random, between, pick, moment } = dice(listing.id);
    const others = people.filter((id) => id !== listing.sellerId);
    const digital = listing.delivery !== null;
    const multiple = digital ? listing.delivery !== 'ACCOUNT' : listing.stocked;
    const busy = random();
    const sales = digital ? Math.floor(busy * 5) : busy < 0.4 ? 1 + Math.floor(busy * 7) : 0;
    const asked = random() < 0.4 ? between(1, 2) : 0;
    const liked = Math.floor(random() ** 2 * Math.min(14, others.length));

    for (let n = 0; multiple && n < sales; n += 1) {
      const order = orderOf(options, listing, others, n);
      if (!order) continue;
      orders.push(order);
      const review = reviewOf(options, order);
      if (review) reviews.push(review);
    }

    const exchanges = QUESTION_TEXTS[options.locale][toneOf(listing.categoryKey)];
    const first = between(0, exchanges.length - 1);
    for (let n = 0; n < asked; n += 1) {
      const [text, answer] = exchanges[(first + n) % exchanges.length]!;
      const createdAt = moment(listing.publishedAt.getTime(), now);
      const answered = random() < 0.85;
      questions.push({
        id: stableId(`demo:${market}:question:${listing.id}:${n}`),
        listingId: listing.id,
        askerId: pick(others),
        text,
        answer: answered ? answer : null,
        answeredAt: answered
          ? moment(createdAt.getTime(), Math.min(now, createdAt.getTime() + DAY))
          : null,
        createdAt,
      });
    }

    const start = between(0, others.length - 1);
    for (let n = 0; n < liked; n += 1) {
      favorites.push({
        userId: others[(start + n) % others.length]!,
        listingId: listing.id,
        priceAtSave: listing.savedPriceMinor,
        createdAt: moment(listing.publishedAt.getTime(), now),
      });
    }
  }

  const follows = stores.flatMap((storeUserId) => {
    const { random, moment } = dice(stableId(`demo:${market}:followers:${storeUserId}`));
    const share = 0.35 + random() * 0.55;
    return people
      .filter((userId) => userId !== storeUserId && random() < share)
      .map((userId) => ({ userId, storeUserId, createdAt: moment(now - 40 * DAY, now) }));
  });
  const sellerFollows = sellers.flatMap((sellerId) => {
    const { random, moment } = dice(stableId(`demo:${market}:followers:${sellerId}`));
    const share = 0.1 + random() * 0.4;
    return people
      .filter((userId) => userId !== sellerId && random() < share)
      .map((userId) => ({ userId, sellerId, createdAt: moment(now - 40 * DAY, now) }));
  });
  return { orders, reviews, questions, favorites, follows, sellerFollows };
}

/** Tamamlanmış sipariş; ilan yayımlanalı beri bu kadar zaman geçmediyse null. */
function orderOf(
  { market, currency, payments, parcelMinor, now }: ActivityOptions,
  listing: ActivityListing,
  buyers: readonly string[],
  n: number,
): DemoOrder | null {
  const id = stableId(`demo:${market}:order:${listing.id}:${n}`);
  const { random, between, pick } = dice(id);
  const digital = listing.delivery !== null;
  const buyerId = pick(buyers);
  const quantity = digital && random() < 0.2 ? between(2, 3) : 1;
  const checkout = between(20, 300) * SECOND;
  const shipping = digital ? 0 : between(3, 30) * HOUR;
  const delivery =
    listing.delivery === 'INSTANT'
      ? between(2, 9) * SECOND
      : digital
        ? between(90, 45 * 60) * SECOND
        : between(20, 60) * HOUR;
  const approval = digital ? between(2, 40) * MINUTE : between(2, 40) * HOUR;
  // Yeni siparişler daha sık: "son teslimatlar" bandı güncel görünür.
  const recency = 1 - random() ** 2;

  const latest = now.getTime() - approval - delivery - shipping;
  const earliest = Math.max(listing.publishedAt.getTime(), now.getTime() - WINDOW) + checkout;
  if (latest <= earliest) return null;
  const paidAt = new Date(Math.round(earliest + recency * (latest - earliest)));
  const shippedAt = digital ? null : new Date(paidAt.getTime() + shipping);
  const deliveredAt = new Date(paidAt.getTime() + shipping + delivery);
  const completedAt = new Date(deliveredAt.getTime() + approval);

  const quote = quoteOrder(payments, {
    item: money(Number(listing.priceMinor) * quantity, currency),
    shipping: money(digital ? 0 : parcelMinor, currency),
    shippingPayer: 'BUYER',
    categoryKeys: chainOf(listing.categoryKey),
  });
  const { sellerId } = listing;
  const event = (
    name: OrderEvent,
    from: OrderStatus,
    to: OrderStatus,
    actor: OrderActor,
    actorId: string | null,
    createdAt: Date,
  ): DemoOrderEvent => ({ event: name, from, to, actor, actorId, createdAt });
  const delivered = shippedAt
    ? [
        event('shipped', 'PAID', 'SHIPPED', 'SELLER', sellerId, shippedAt),
        event('delivered', 'SHIPPED', 'DELIVERED', 'PROVIDER', null, deliveredAt),
      ]
    : listing.delivery === 'INSTANT'
      ? [event('digitalDelivered', 'PAID', 'DELIVERED', 'SYSTEM', null, deliveredAt)]
      : [event('manualDelivered', 'PAID', 'DELIVERED', 'SELLER', sellerId, deliveredAt)];
  return {
    id,
    listingId: listing.id,
    listingTitle: listing.title,
    sellerId,
    buyerId,
    fulfillment: digital ? 'DIGITAL' : 'SHIPPING',
    digitalDelivery: listing.delivery,
    quantity,
    itemMinor: BigInt(quote.item.amountMinor),
    shippingMinor: BigInt(quote.shipping.amountMinor),
    buyerServiceFeeMinor: BigInt(quote.buyerServiceFee.amountMinor),
    buyerTotalMinor: BigInt(quote.buyerTotal.amountMinor),
    sellerCommissionMinor: BigInt(quote.sellerCommission.amountMinor),
    sellerNetMinor: BigInt(quote.sellerNet.amountMinor),
    createdAt: new Date(paidAt.getTime() - checkout),
    paidAt,
    shippedAt,
    deliveredAt,
    completedAt,
    events: [
      event('paid', 'PENDING_PAYMENT', 'PAID', 'PROVIDER', null, paidAt),
      ...delivered,
      event('approved', 'DELIVERED', 'COMPLETED', 'BUYER', buyerId, completedAt),
    ],
  };
}

/** Alıcıların bir bölümü yorum yazar; satıcı bir bölümünü yanıtlar. */
function reviewOf({ market, locale, now }: ActivityOptions, order: DemoOrder): DemoReview | null {
  const id = stableId(`demo:${market}:review:${order.id}`);
  const { random, pick, moment } = dice(id);
  if (random() >= 0.6) return null;
  const rating = ratingOf(random());
  const mood = moodOf(rating);
  const goods = order.fulfillment === 'DIGITAL' ? 'digital' : 'shipped';
  const closed = order.completedAt.getTime();
  const createdAt = moment(closed, Math.min(now.getTime(), closed + 3 * DAY));
  const written = random() < 0.8;
  const replied = written && random() < 0.35;
  return {
    id,
    orderId: order.id,
    sellerId: order.sellerId,
    buyerId: order.buyerId,
    rating,
    comment: written ? pick(REVIEW_TEXTS[locale][goods][mood]) : null,
    reply: replied ? pick(REPLY_TEXTS[locale][mood === 'good' ? 'good' : 'bad']) : null,
    repliedAt: replied ? moment(createdAt.getTime(), now.getTime()) : null,
    createdAt,
  };
}

interface WriteOptions extends Pick<ActivityOptions, 'currency' | 'locale'> {
  /** Kodlu siparişte alıcının gördüğü (satılmış) kod. */
  readonly code: (
    order: DemoOrder,
  ) => Omit<Prisma.DigitalCodeCreateManyInput, 'status' | 'orderId' | 'soldAt'>;
}

export interface ActivityCounts {
  readonly orders: number;
  readonly reviews: number;
  readonly questions: number;
  readonly favorites: number;
  readonly follows: number;
}

/**
 * Hareketi yazar; var olan kayda dokunmaz. Sipariş, olayları, defter kayıtları ve yorumu aynı
 * işlemdedir. Defter satırları sipariş akışındakiyle aynı kuraldan gelir (`holdLines`,
 * `releaseLines`); geçmiş tarihle ve toplu yazıldığı için `ledger.post` kullanılmaz, dengeyi ve
 * para birimini veritabanı tetikleyicileri denetler. Ödeme kaydı açılmaz: bu para kuruluşta yoktur
 * ve mutabakata girmemelidir.
 */
export async function writeDemoActivity(
  db: Database,
  activity: DemoActivity,
  { currency, locale, code }: WriteOptions,
): Promise<ActivityCounts> {
  const reviewOfOrder = new Map(activity.reviews.map((review) => [review.orderId, review]));
  const accounts = new Map<string, string>();
  const counts = { orders: 0, reviews: 0, questions: 0, favorites: 0, follows: 0 };

  await inChunks(activity.orders, BATCH, async (chunk) => {
    const known = new Set(
      (
        await db.order.findMany({
          where: { id: { in: chunk.map((order) => order.id) } },
          select: { id: true },
        })
      ).map((row) => row.id),
    );
    const orders = chunk.filter((order) => !known.has(order.id));
    if (orders.length === 0) return;
    const entries = orders.flatMap((order) =>
      (
        [
          ['paid', holdLines(order), order.paidAt],
          ['approved', releaseLines(order), order.completedAt],
        ] as const
      ).map(([event, lines, createdAt]) => ({
        id: stableId(`demo:entry:${order.id}:${event}`),
        kind: `order.${event}`,
        idempotencyKey: `order:${order.id}:${event}`,
        orderId: order.id,
        createdAt,
        lines: lines.filter((line) => line.amountMinor !== 0n),
      })),
    );
    for (const { account } of entries.flatMap((entry) => entry.lines)) {
      const code = accountCode(account);
      if (accounts.has(code)) continue;
      const row = await db.ledgerAccount.upsert({
        where: { code },
        create: { code, type: account.type, currency, userId: account.userId ?? null },
        update: {},
      });
      accounts.set(code, row.id);
    }
    const reviews = orders.flatMap((order) => reviewOfOrder.get(order.id) ?? []);
    await db.$transaction([
      db.order.createMany({
        data: orders.map(({ events: _events, ...order }) => ({
          ...order,
          status: 'COMPLETED' as const,
          currency,
          paymentDeadline: new Date(order.createdAt.getTime() + 30 * MINUTE),
          ...(order.fulfillment === 'SHIPPING' && { parcelSize: 'M' as const }),
        })),
      }),
      db.orderEvent.createMany({
        data: orders.flatMap((order) => order.events.map((e) => ({ ...e, orderId: order.id }))),
      }),
      db.journalEntry.createMany({ data: entries.map(({ lines: _lines, ...entry }) => entry) }),
      db.posting.createMany({
        data: entries.flatMap((entry) =>
          entry.lines.map((line) => ({
            entryId: entry.id,
            accountId: accounts.get(accountCode(line.account))!,
            amountMinor: line.amountMinor,
            currency,
          })),
        ),
      }),
      db.digitalCode.createMany({
        data: orders
          .filter((order) => order.digitalDelivery === 'INSTANT')
          .flatMap((order) =>
            Array.from({ length: order.quantity }, () => ({
              ...code(order),
              status: 'SOLD' as const,
              orderId: order.id,
              reservedAt: order.createdAt,
              soldAt: order.deliveredAt,
              createdAt: order.createdAt,
            })),
          ),
      }),
      db.review.createMany({ data: reviews.map((review) => ({ ...review, locale })) }),
    ]);
    counts.orders += orders.length;
    counts.reviews += reviews.length;
  });

  const add = async (
    key: 'questions' | 'favorites' | 'follows',
    write: Promise<{ readonly count: number }>,
  ) => {
    counts[key] += (await write).count;
  };
  await inChunks(activity.questions, BATCH, (rows) =>
    add(
      'questions',
      db.listingQuestion.createMany({
        data: rows.map((row) => ({ ...row, locale })),
        skipDuplicates: true,
      }),
    ),
  );
  // Fiyat düşüşü e-postası uydurma adreslere gitmesin.
  await inChunks(activity.favorites, BATCH * 5, (rows) =>
    add(
      'favorites',
      db.favorite.createMany({
        data: rows.map((row) => ({ ...row, notify: false })),
        skipDuplicates: true,
      }),
    ),
  );
  await inChunks(activity.follows, BATCH * 5, (rows) =>
    add('follows', db.storeFollow.createMany({ data: rows, skipDuplicates: true })),
  );
  await inChunks(activity.sellerFollows, BATCH * 5, (rows) =>
    add('follows', db.sellerFollow.createMany({ data: rows, skipDuplicates: true })),
  );
  return counts;
}
