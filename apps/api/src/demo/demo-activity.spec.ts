import { getMarketConfig } from '@argus/config';
import { MARKETS, type Market } from '@argus/types';
import { stableId } from '../catalog/seed/stable-id.js';
import { holdLines, releaseLines } from '../orders/order-machine.js';
import { createDemoActivity, type ActivityListing } from './demo-activity.js';
import type { DemoLocale } from './demo-content.js';

const NOW = new Date('2026-12-27T12:00:00Z');
const DAY = 86_400_000;
const PEOPLE = Array.from({ length: 12 }, (_, i) => `buyer-${i}`);

const listing = (n: number, extra: Partial<ActivityListing>): ActivityListing => ({
  id: stableId(`listing-${n}`),
  sellerId: 'shop',
  categoryKey: 'fashion.shoes',
  title: `İlan ${n}`,
  priceMinor: 45_000n,
  savedPriceMinor: 45_000n,
  delivery: null,
  stocked: true,
  publishedAt: new Date(NOW.getTime() - 14 * DAY),
  ...extra,
});
const many = (from: number, count: number, extra: Partial<ActivityListing>) =>
  Array.from({ length: count }, (_, i) => listing(from + i, extra));

const LISTINGS = [
  ...many(0, 40, { categoryKey: 'digital.epin', delivery: 'INSTANT', stocked: false }),
  ...many(100, 40, { categoryKey: 'digital.gameCurrency', delivery: 'MANUAL' }),
  ...many(200, 40, { categoryKey: 'digital.gameAccount', delivery: 'ACCOUNT', stocked: false }),
  ...many(300, 40, {}),
  ...many(400, 40, { categoryKey: 'vehicles.cars', sellerId: 'buyer-0', stocked: false }),
  ...many(500, 40, { publishedAt: new Date(NOW.getTime() - 60_000) }),
];

const activity = (market: Market) => {
  const config = getMarketConfig(market);
  return createDemoActivity({
    market,
    currency: config.currency,
    locale: config.defaultLocale as DemoLocale,
    payments: config.payments,
    parcelMinor: config.shipping.parcelPrices.M,
    listings: LISTINGS,
    stores: ['shop'],
    sellers: ['buyer-0', 'person'],
    people: PEOPLE,
    now: NOW,
  });
};
const seconds = (from: Date, to: Date) => (to.getTime() - from.getTime()) / 1000;
const byId = new Map(LISTINGS.map((l) => [l.id, l]));

describe.each(MARKETS)('createDemoActivity (%s)', (market) => {
  const result = activity(market);

  it('aynı girdiyle aynı kayıtları üretir; kimlikler tekildir', () => {
    expect(activity(market)).toEqual(result);
    for (const rows of [result.orders, result.reviews, result.questions]) {
      expect(rows.length).toBeGreaterThan(20);
      expect(new Set(rows.map((row) => row.id)).size).toBe(rows.length);
    }
  });

  it('yalnızca stoklu ilan satılır; tek parça ilan ve hesap yayında kalır', () => {
    const sold = new Set(result.orders.map((o) => byId.get(o.listingId)!.categoryKey));
    expect([...sold].sort()).toEqual(['digital.epin', 'digital.gameCurrency', 'fashion.shoes']);
  });

  it('zaman sırası gerçektir: ilan, ödeme, teslim, onay; hepsi geçmişte ve son 30 günde', () => {
    for (const order of result.orders) {
      const { publishedAt } = byId.get(order.listingId)!;
      const times = [
        publishedAt,
        order.createdAt,
        order.paidAt,
        ...(order.shippedAt ? [order.shippedAt] : []),
        order.deliveredAt,
        order.completedAt,
        NOW,
      ].map((date) => date.getTime());
      expect(times).toEqual([...times].sort((a, b) => a - b));
      expect(seconds(order.createdAt, NOW)).toBeLessThan(30 * 86_400);
      expect(order.buyerId).not.toBe(order.sellerId);
      expect(order.events.at(-1)).toMatchObject({ event: 'approved', to: 'COMPLETED' });
    }
  });

  it('teslim süreleri farklıdır: kodlu ilan saniyeler, elle teslim dakikalar', () => {
    const times = (delivery: string) =>
      result.orders
        .filter((o) => o.digitalDelivery === delivery)
        .map((o) => seconds(o.paidAt, o.deliveredAt));
    expect(Math.max(...times('INSTANT'))).toBeLessThan(15);
    expect(Math.min(...times('MANUAL'))).toBeGreaterThanOrEqual(60);
    expect(new Set(times('MANUAL')).size).toBeGreaterThan(10);
  });

  it('tahsilat ve dağıtım kayıtları dengelidir', () => {
    for (const order of result.orders) {
      for (const lines of [holdLines(order), releaseLines(order)]) {
        expect(lines.reduce((sum, line) => sum + line.amountMinor, 0n)).toBe(0n);
      }
      expect(order.sellerNetMinor).toBeGreaterThan(0n);
    }
  });

  it('yorum ve sorular pazarın dilindedir; satıcı kendine soru sormaz', () => {
    const texts = [
      ...result.reviews.flatMap((r) => [r.comment, r.reply]),
      ...result.questions.flatMap((q) => [q.text, q.answer]),
    ].filter((text): text is string => text !== null);
    expect(texts.every((text) => /[а-я]/i.test(text) === (market === 'BG'))).toBe(true);
    for (const review of result.reviews) {
      expect(review.rating).toBeGreaterThanOrEqual(1);
      expect(review.rating).toBeLessThanOrEqual(5);
      expect(review.createdAt.getTime()).toBeLessThanOrEqual(NOW.getTime());
    }
    for (const question of result.questions) {
      expect(question.askerId).not.toBe(byId.get(question.listingId)!.sellerId);
    }
    expect(result.questions.some((q) => q.answer === null)).toBe(true);
  });

  it('favori ve takip çiftleri tekildir; kimse kendi ilanını veya mağazasını eklemez', () => {
    const favorites = result.favorites.map((f) => `${f.userId}:${f.listingId}`);
    expect(new Set(favorites).size).toBe(favorites.length);
    expect(result.favorites.some((f) => f.userId === byId.get(f.listingId)!.sellerId)).toBe(false);
    expect(result.follows.length).toBeGreaterThan(2);
    expect(result.follows.some((f) => f.userId === f.storeUserId)).toBe(false);
    expect(result.sellerFollows.length).toBeGreaterThan(0);
    expect(result.sellerFollows.some((f) => f.userId === f.sellerId)).toBe(false);
  });
});
