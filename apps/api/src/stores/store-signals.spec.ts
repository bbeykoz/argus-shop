import { matches, toSignal, type StoreSignalRow } from './store-signals.service.js';

const rules = {
  reviews: { minCount: 3 },
  storeStats: { windowDays: 90, minOrders: 5 },
  signals: { topRatedMin: 4.5, fastShippingHours: 24, cacheMinutes: 15 },
  sellerLevels: [
    { level: 'bronze' as const, minSales: 5, minSuccessRate: 0, minRating: 0 },
    { level: 'silver' as const, minSales: 25, minSuccessRate: 0.9, minRating: 4 },
  ],
};
const row = (over: Partial<StoreSignalRow> = {}): StoreSignalRow => ({
  id: 'u1',
  kycLevel: 1,
  ratings: null,
  digitalCount: null,
  digitalSeconds: null,
  physicalCount: null,
  physicalSeconds: null,
  totalSales: null,
  completed: null,
  failed: null,
  ...over,
});

describe('mağaza sinyalleri', () => {
  it('yorumsuz, siparişsiz mağaza: puan yok, tik yok, hızlı değil', () => {
    expect(toSignal(row(), rules)).toEqual({
      rating: null,
      reviewCount: 0,
      verified: false,
      fast: false,
      sales: 0,
      level: null,
    });
  });

  it('seviye: toplam satış, dönemin teslim oranı ve puan birlikte', () => {
    const busy = { totalSales: 40, completed: 20, failed: 0 };
    expect(toSignal(row(busy), rules)).toMatchObject({ sales: 40, level: 'silver' });
    expect(toSignal(row({ ...busy, failed: 5 }), rules).level).toBe('bronze');
    const ratings = [{ rating: 3, count: 5 }];
    expect(toSignal(row({ ...busy, ratings }), rules).level).toBe('bronze');
  });

  it('yeterli yorumla ortalama; minCount altında puan yok ama sayı var', () => {
    const rated = toSignal(
      row({
        ratings: [
          { rating: 5, count: 3 },
          { rating: 4, count: 1 },
        ],
      }),
      rules,
    );
    expect(rated).toMatchObject({ rating: 4.8, reviewCount: 4 });
    expect(matches(rated, 'topRated', rules)).toBe(true);
    const few = toSignal(row({ ratings: [{ rating: 5, count: 2 }] }), rules);
    expect(few).toMatchObject({ rating: null, reviewCount: 2 });
    expect(matches(few, 'topRated', rules)).toBe(false);
    const low = toSignal(row({ ratings: [{ rating: 4, count: 5 }] }), rules);
    expect(matches(low, 'topRated', rules)).toBe(false);
  });

  it('KYC 2 ve üstü tik alır', () => {
    expect(toSignal(row({ kycLevel: 2 }), rules).verified).toBe(true);
    expect(toSignal(row({ kycLevel: 3 }), rules).verified).toBe(true);
  });

  it('hızlı teslimat: yeterli siparişte ortalama eşik altında; az siparişte sayılmaz', () => {
    const fast = toSignal(row({ physicalCount: 5, physicalSeconds: 20 * 3600 }), rules);
    expect(fast.fast).toBe(true);
    expect(matches(fast, 'fast', rules)).toBe(true);
    expect(toSignal(row({ physicalCount: 5, physicalSeconds: 30 * 3600 }), rules).fast).toBe(false);
    expect(toSignal(row({ physicalCount: 4, physicalSeconds: 3600 }), rules).fast).toBe(false);
    expect(
      toSignal(
        row({ digitalCount: 6, digitalSeconds: 60, physicalCount: 5, physicalSeconds: 48 * 3600 }),
        rules,
      ).fast,
    ).toBe(false);
  });
});
