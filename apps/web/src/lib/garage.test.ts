import { describe, expect, it } from 'vitest';
import { dateTone, garageFields, garageShape, garageTotal, hasChart } from './garage';
import type { PublicAttribute } from './listing-api';

const money = (amountMinor: number) => ({ amountMinor, currency: 'TRY' as const });
const estimate = (amountMinor: number) => ({
  value: money(amountMinor),
  low: money(1),
  high: money(2),
  count: 5,
  scope: 'series',
});

describe('garaj', () => {
  it('toplam, değeri bilinenlerden; hiçbiri bilinmiyorsa yok', () => {
    expect(
      garageTotal(
        [{ estimate: estimate(100) }, { estimate: null }, { estimate: estimate(50) }],
        'TRY',
      ),
    ).toEqual(money(150));
    expect(garageTotal([{ estimate: null }], 'TRY')).toBeNull();
  });

  it('grafik üç bilinen haftadan sonra', () => {
    const point = (amountMinor: number | null) => ({ week: '2026-12-28', amountMinor });
    expect(hasChart({ history: [point(1), point(null), point(2)] })).toBe(false);
    expect(hasChart({ history: [point(1), point(2), point(3)] })).toBe(true);
  });

  it('alanlar formun sırasıyla; zorunluluk garaja göre, şemada olmayan atlanır', () => {
    const attribute = (key: string, required: boolean) => ({ key, required }) as PublicAttribute;
    expect(
      garageFields(
        [attribute('km', false), attribute('brand', false), attribute('sunroof', true)],
        {
          fields: ['brand', 'km', 'gear'],
          required: ['brand'],
        },
      ),
    ).toEqual([
      { key: 'brand', required: true },
      { key: 'km', required: false },
    ]);
  });

  it('son günün aciliyeti', () => {
    expect([null, -1, 0, 7, 8, 30, 31].map(dateTone)).toEqual([
      'unknown',
      'late',
      'soon',
      'soon',
      'near',
      'near',
      'far',
    ]);
  });

  it('sahne kategoriden', () => {
    expect(garageShape('realEstate.housing.sale')).toBe('home');
    expect(garageShape('vehicles.motorcycles')).toBe('motorcycle');
    expect(garageShape('vehicles.electric')).toBe('car');
    expect(garageShape(undefined)).toBe('car');
  });
});
