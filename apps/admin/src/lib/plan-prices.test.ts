import { getMarketConfig } from '@argus/config';
import { describe, expect, it } from 'vitest';
import { asPlans, perMonth, savingPercent, withPlan, withPrice } from './plan-prices';

const plans = getMarketConfig('TR').stores.plans;

describe('paket fiyatları tablosu', () => {
  it('fiyat yalnızca seçilen paket ve dönemde değişir', () => {
    const next = withPrice(plans, 'retail', 1, 124_990);
    expect(next.find((p) => p.code === 'retail')!.periods).toEqual([
      { months: 1, priceMinor: 124_990 },
      ...plans.find((p) => p.code === 'retail')!.periods.slice(1),
    ]);
    expect(next.filter((p) => p.code !== 'retail')).toEqual(
      plans.filter((p) => p.code !== 'retail'),
    );
  });

  it('satış durumu ve sayısal alanlar', () => {
    expect(withPlan(plans, 'retail', { onSale: false }).at(-1)).toMatchObject({ onSale: false });
    expect(withPlan(plans, 'retail', { seats: 9 }).at(-1)).toMatchObject({ seats: 9 });
  });

  it('aylık karşılık ve aylık pakete göre kazanç', () => {
    const retail = {
      ...plans[0]!,
      periods: [
        { months: 1, priceMinor: 100_00 },
        { months: 3, priceMinor: 270_00 },
        { months: 12, priceMinor: 1_300_00 },
      ],
    };
    expect(perMonth(retail.periods[1]!)).toBe(90_00);
    expect(savingPercent(retail, retail.periods[0]!)).toBeNull();
    expect(savingPercent(retail, retail.periods[1]!)).toBe(10);
    // Uzun dönem aylıktan pahalıysa eksi döner: panel uyarır.
    expect(savingPercent(retail, retail.periods[2]!)).toBe(-8);
  });

  it('beklenmeyen değer tabloda açılmaz', () => {
    expect(asPlans(plans)).toBe(plans);
    expect(asPlans(null)).toBeNull();
    expect(asPlans([{ code: 'x' }])).toBeNull();
  });
});
