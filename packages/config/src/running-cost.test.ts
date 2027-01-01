import { MARKETS } from '@argus/types';
import { describe, expect, it } from 'vitest';
import { marketDefaults } from './markets.js';
import { hasRunningLoan, runningCost, runningCostCar, typicalUse } from './running-cost.js';
import { runningCostSchema } from './schema.js';

const TR = marketDefaults('TR');
const BG = marketDefaults('BG');

const listing = (attributes: Record<string, unknown>, priceMinor = 100_000_000) => ({
  categoryKeys: ['vehicles', 'vehicles.cars'],
  priceMinor,
  year: 2027,
  attributes,
});
const car = (attributes: Record<string, unknown> = {}, config = TR) =>
  runningCostCar(
    config.runningCost,
    listing({ fuel: 'petrol', year: 2022, engineCc: 1_500, powerHp: 136, ...attributes }),
  )!;
const input = (over: object = {}, market = TR) => {
  const of = car({}, market);
  return {
    car: of,
    yearlyKm: 12_000,
    per100Tenths: 70,
    unitMinor: 8_000,
    casco: false,
    loan: false,
    ...over,
  };
};
const row = (cost: ReturnType<typeof runningCost>, key: string) =>
  cost.rows.find((item) => item.key === key)?.monthlyMinor;

describe('aracın aylık maliyeti', () => {
  it('ilandan okunan araç; yakıtı, yılı ya da kategorisi uymayan ilanda hesap yok', () => {
    expect(car()).toMatchObject({ fuel: 'petrol', age: 5, engineCc: 1_500 });
    expect(car().powerKw).toBeCloseTo(100, 0);
    const of = (attributes: Record<string, unknown>, categoryKeys = ['vehicles.cars']) =>
      runningCostCar(TR.runningCost, { ...listing(attributes), categoryKeys });
    expect(of({ year: 2022 })).toBeNull();
    expect(of({ fuel: 'kömür', year: 2022 })).toBeNull();
    expect(of({ fuel: 'petrol' })).toBeNull();
    expect(of({ fuel: 'petrol', year: 2022 }, ['vehicles.marine'])).toBeNull();
    // Gelecek model yılı eksi yaş vermez.
    expect(of({ fuel: 'petrol', year: 2028 })?.age).toBe(0);
  });

  it('yakıt: 12.000 km, 7 litre, 80 TL: ayda 5.600 TL', () => {
    const cost = runningCost(TR.runningCost, TR.loan, input());
    expect(row(cost, 'fuel')).toBe(560_000);
    expect(cost.monthlyMinor).toBe(cost.rows.reduce((sum, item) => sum + item.monthlyMinor, 0));
    // Vinyet yalnızca Bulgaristan'da.
    expect(row(cost, 'vignette')).toBeUndefined();
    expect(row(runningCost(BG.runningCost, BG.loan, input({}, BG)), 'vignette')).toBeGreaterThan(0);
  });

  it('vergi yaşla azalır, motorla artar; elektrikli araçta indirimli ya da yok', () => {
    const tax = (attributes: Record<string, unknown>, market = TR) =>
      row(
        runningCost(market.runningCost, market.loan, input({ car: car(attributes, market) })),
        'tax',
      ) ?? 0;
    expect(tax({ year: 2026 })).toBeGreaterThan(tax({ year: 2010 }));
    expect(tax({ engineCc: 2_000 })).toBeGreaterThan(tax({ engineCc: 1_200 }));
    expect(tax({ fuel: 'electric' })).toBeLessThan(tax({}) / 2);
    expect(tax({ fuel: 'electric' }, BG)).toBe(0);
    expect(tax({ powerHp: 200 }, BG)).toBeGreaterThan(tax({ powerHp: 90 }, BG));
  });

  it('kasko ve kredi istenirse eklenir; kredi kilometre maliyetine girmez', () => {
    const plain = runningCost(TR.runningCost, TR.loan, input());
    const casco = runningCost(TR.runningCost, TR.loan, input({ casco: true }));
    expect(casco.monthlyMinor - plain.monthlyMinor).toBe(
      Math.round((100_000_000 * TR.runningCost.cascoBps) / 10_000 / 12),
    );
    const loan = runningCost(TR.runningCost, TR.loan, input({ loan: true }));
    expect(row(loan, 'loan')).toBeGreaterThan(0);
    expect(loan.perKmMinor).toBe(plain.perKmMinor);
    expect(hasRunningLoan(TR.loan, 100_000_000)).toBe(true);
    // Üst kademede kredi verilmez.
    expect(hasRunningLoan(TR.loan, 900_000_000)).toBe(false);
    expect(runningCost(TR.runningCost, TR.loan, input({ yearlyKm: 0 }))).toMatchObject({
      perKmMinor: 0,
    });
  });

  it('büyük motor daha çok yakar; elektrikte motor hacmine bakılmaz', () => {
    const use = (attributes: Record<string, unknown>) =>
      typicalUse(TR.runningCost, car(attributes));
    expect(use({ engineCc: 3_000 })).toBeGreaterThan(use({ engineCc: 1_200 }));
    expect(use({ engineCc: undefined })).toBe(TR.runningCost.fuels.petrol.per100Tenths);
    expect(use({ fuel: 'electric', engineCc: 9_000 })).toBe(
      TR.runningCost.fuels.electric.per100Tenths,
    );
  });

  it('kademeler artar, yalnızca sonuncusu açık uçludur', () => {
    for (const market of MARKETS) {
      const config = marketDefaults(market).runningCost;
      expect(runningCostSchema.safeParse(config).success).toBe(true);
      const tiers = config.tax.tiers.map((tier) => ({ ...tier, upTo: null }));
      expect(
        runningCostSchema.safeParse({ ...config, tax: { ...config.tax, tiers } }).success,
      ).toBe(false);
    }
  });
});
