import { getMarketConfig, type StoresConfig } from '@argus/config';
import {
  addMonths,
  daysLeft,
  extendPeriod,
  findPlan,
  isActive,
  isValidSlug,
  periodPrice,
  quotaLimit,
  seatLimit,
} from './store-plan.js';

const config: StoresConfig = {
  freeQuotas: { vehicles: 3, realEstate: 3 },
  plans: [
    {
      code: 'gallery',
      onSale: true,
      categories: ['vehicles'],
      quotas: { vehicles: 100 },
      periods: [{ months: 1, priceMinor: 1000 }],
      monthlyCreditMinor: 500,
      seats: 5,
    },
    {
      code: 'small',
      onSale: true,
      categories: ['vehicles'],
      quotas: { vehicles: 2 },
      periods: [{ months: 1, priceMinor: 500 }],
      monthlyCreditMinor: 0,
      seats: 2,
    },
    {
      code: 'epinDealer',
      onSale: true,
      categories: ['digital'],
      quotas: {},
      periods: [{ months: 3, priceMinor: 900 }],
      monthlyCreditMinor: 250,
      seats: 3,
    },
  ],
  reminderDays: 7,
  renewLeadDays: 1,
  inviteDays: 7,
  signals: { topRatedMin: 4.5, fastShippingHours: 24, cacheMinutes: 15 },
  stock: { max: 1000, maxQuantityPerOrder: 10, maxVariants: 60, lowAt: 5 },
  bulkUpload: { maxRows: 500, maxDrafts: 500, priceWarnPercent: 50 },
  bestSellers: { windowDays: 90 },
  priceDrop: { windowDays: 14, referenceDays: 30, minHeldDays: 7, minPercent: 5 },
};

describe('mağaza planları', () => {
  it('plan ve dönem fiyatı yapılandırmadan', () => {
    expect(findPlan(config, 'gallery')?.code).toBe('gallery');
    expect(findPlan(config, 'removed')).toBeUndefined();
    expect(periodPrice(findPlan(config, 'epinDealer')!, 3)).toBe(900);
    expect(periodPrice(findPlan(config, 'epinDealer')!, 1)).toBeUndefined();
  });

  it('kota: ücretsiz kotası olmayan kategori sınırsız; plan yükseltir, düşüremez', () => {
    expect(quotaLimit(config, 'digital', ['epinDealer'])).toBeNull();
    expect(quotaLimit(config, 'vehicles', [])).toBe(3);
    expect(quotaLimit(config, 'vehicles', ['small'])).toBe(3);
    expect(quotaLimit(config, 'vehicles', ['small', 'gallery'])).toBe(100);
    expect(quotaLimit(config, 'realEstate', ['gallery', 'removed'])).toBe(3);
  });

  it('pazar yapılandırmasındaki planların kotaları planın kategorilerinde', () => {
    for (const market of ['TR', 'BG'] as const) {
      const stores = getMarketConfig(market).stores;
      expect(stores.plans.map((p) => p.code)).toEqual([
        'gallery',
        'realEstateOffice',
        'epinDealer',
        'retail',
      ]);
      expect(quotaLimit(stores, 'vehicles', ['gallery'])).toBeGreaterThan(
        stores.freeQuotas.vehicles!,
      );
    }
  });

  it('takvim ayı: ay sonu taşmaz, yıl döner', () => {
    expect(addMonths(new Date('2027-01-31T10:00:00Z'), 1).toISOString()).toBe(
      '2027-02-28T10:00:00.000Z',
    );
    expect(addMonths(new Date('2028-01-31T10:00:00Z'), 1).toISOString()).toBe(
      '2028-02-29T10:00:00.000Z',
    );
    expect(addMonths(new Date('2027-11-15T00:00:00Z'), 3).toISOString()).toBe(
      '2028-02-15T00:00:00.000Z',
    );
    expect(addMonths(new Date('2027-03-31T00:00:00Z'), 12).toISOString()).toBe(
      '2028-03-31T00:00:00.000Z',
    );
  });

  it('uzatma: etkin abonelik bitişinden, biten veya iptal edilen şimdiden', () => {
    const now = new Date('2027-01-10T00:00:00Z');
    const startsAt = new Date('2026-12-10T00:00:00Z');
    const active = { startsAt, endsAt: new Date('2027-01-20T00:00:00Z'), cancelledAt: null };
    expect(extendPeriod(active, 1, now)).toEqual({
      startsAt,
      endsAt: new Date('2027-02-20T00:00:00Z'),
    });
    const ended = { ...active, endsAt: new Date('2027-01-05T00:00:00Z') };
    expect(extendPeriod(ended, 1, now)).toEqual({
      startsAt: now,
      endsAt: new Date('2027-02-10T00:00:00Z'),
    });
    expect(extendPeriod({ ...active, cancelledAt: now }, 1, now).startsAt).toBe(now);
    expect(extendPeriod(null, 1, now).startsAt).toBe(now);
    expect(isActive(active, now)).toBe(true);
    expect(isActive(ended, now)).toBe(false);
  });

  it('kalan gün yukarı yuvarlanır, geçmiş 0', () => {
    const now = new Date('2027-01-10T00:00:00Z');
    expect(daysLeft(new Date('2027-01-10T01:00:00Z'), now)).toBe(1);
    expect(daysLeft(new Date('2027-01-17T00:00:00Z'), now)).toBe(7);
    expect(daysLeft(new Date('2027-01-09T00:00:00Z'), now)).toBe(0);
  });

  it('mağaza adresi kuralları', () => {
    for (const slug of ['oto-yildiz', 'abc', 'emlak2027', 'a1-b2-c3']) {
      expect(isValidSlug(slug)).toBe(true);
    }
    for (const slug of [
      'ab',
      '-oto',
      'oto-',
      'oto--yildiz',
      'Oto',
      'öz-oto',
      'admin',
      'a'.repeat(41),
    ]) {
      expect(isValidSlug(slug)).toBe(false);
    }
  });

  it('koltuk: etkin planların en yükseği, plan yoksa 0', () => {
    expect(seatLimit(config, [])).toBe(0);
    expect(seatLimit(config, ['small'])).toBe(2);
    expect(seatLimit(config, ['small', 'gallery', 'epinDealer'])).toBe(5);
    expect(seatLimit(config, ['removed'])).toBe(0);
  });
});
