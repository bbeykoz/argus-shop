import { getMarketConfig } from '@argus/config';
import {
  highlightsAt,
  latestEnds,
  priceItems,
  PromotionPlanError,
  rotationSeed,
  scheduleItems,
  totalOf,
} from './promotion-plan.js';

const DAY = 86_400_000;
const NOW = new Date('2027-01-10T12:00:00Z');
const config = getMarketConfig('TR').promotions;

const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (error) {
    return (error as PromotionPlanError).code;
  }
  return null;
};

describe('doping fiyatı', () => {
  it('fiyat yapılandırmadan; toplam kalemlerin toplamı', () => {
    const items = priceItems(config, [
      { kind: 'SHOWCASE', days: 7 },
      { kind: 'URGENT', days: 14 },
    ]);
    expect(items).toEqual([
      { kind: 'SHOWCASE', days: 7, priceMinor: config.products.SHOWCASE![0]!.priceMinor },
      { kind: 'URGENT', days: 14, priceMinor: config.products.URGENT![1]!.priceMinor },
    ]);
    expect(totalOf(items)).toBe(items[0]!.priceMinor + items[1]!.priceMinor);
  });

  it('satılmayan süre veya ürün ve aynı ürünün iki kez seçilmesi hata', () => {
    expect(code(() => priceItems(config, [{ kind: 'URGENT', days: 30 }]))).toBe(
      'promotionUnavailable',
    );
    expect(code(() => priceItems({ ...config, products: {} }, [{ kind: 'TOP', days: 7 }]))).toBe(
      'promotionUnavailable',
    );
    expect(
      code(() =>
        priceItems(config, [
          { kind: 'TOP', days: 7 },
          { kind: 'TOP', days: 14 },
        ]),
      ),
    ).toBe('promotionDuplicate');
  });
});

describe('doping zamanı', () => {
  const item = (kind: 'TOP' | 'BOLD', days: number) => ({ kind, days, priceMinor: 100 });

  it('yeni ürün hemen başlar; süren ürün bitişinden uzar', () => {
    const topEnds = new Date(NOW.getTime() + 3 * DAY);
    const scheduled = scheduleItems(
      [item('TOP', 7), item('BOLD', 7)],
      new Map([['TOP', topEnds]]),
      NOW,
    );
    expect(scheduled[0]).toMatchObject({
      startsAt: topEnds,
      endsAt: new Date(topEnds.getTime() + 7 * DAY),
    });
    expect(scheduled[1]).toMatchObject({
      startsAt: NOW,
      endsAt: new Date(NOW.getTime() + 7 * DAY),
    });
  });

  it('bitişi en çok `maxDaysAhead` gün ileride olabilir', () => {
    const ends = new Map([['TOP' as const, new Date(NOW.getTime() + 85 * DAY)]]);
    expect(code(() => scheduleItems([item('TOP', 7)], ends, NOW, 90))).toBe('promotionTooLong');
    expect(scheduleItems([item('TOP', 7)], ends, NOW)).toHaveLength(1);
    expect(scheduleItems([item('TOP', 5)], ends, NOW, 90)).toHaveLength(1);
  });

  it('ürün başına en geç bitiş; bitmişler yok sayılır', () => {
    const ends = latestEnds(
      [
        { kind: 'TOP', endsAt: new Date(NOW.getTime() + DAY) },
        { kind: 'TOP', endsAt: new Date(NOW.getTime() + 5 * DAY) },
        { kind: 'BOLD', endsAt: new Date(NOW.getTime() - DAY) },
      ],
      NOW,
    );
    expect([...ends]).toEqual([['TOP', new Date(NOW.getTime() + 5 * DAY)]]);
  });
});

describe('kart görünümü ve sıra', () => {
  it('bitişi gelecekte olan doping etkin', () => {
    expect(
      highlightsAt(
        { urgent: '2027-01-11T00:00:00Z', bold: new Date('2027-01-09T00:00:00Z'), frame: null },
        NOW,
      ),
    ).toEqual({ urgent: true, bold: false, frame: false });
  });

  it('tohum dönem boyunca sabit, sonra değişir', () => {
    const seed = rotationSeed(NOW, 10);
    expect(rotationSeed(new Date(NOW.getTime() + 60_000), 10)).toBe(seed);
    expect(rotationSeed(new Date(NOW.getTime() + 10 * 60_000), 10)).toBe(seed + 1);
  });
});
