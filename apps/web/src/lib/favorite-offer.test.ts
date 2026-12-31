import { describe, expect, it } from 'vitest';
import { offerPresets, savingRate } from './favorite-offer';

describe('savingRate', () => {
  it('yüzdeyi aşağı yuvarlar; indirim yoksa sıfır', () => {
    expect(savingRate(100_000, 90_000)).toBe(0.1);
    expect(savingRate(100_000, 90_900)).toBe(0.09);
    expect(savingRate(100_000, 100_000)).toBe(0);
    expect(savingRate(0, 0)).toBe(0);
  });
});

describe('offerPresets', () => {
  it('tam liraya iner ve aralık dışını atar', () => {
    expect(offerPresets(99_950, { min: 49_975, max: 94_952 })).toEqual([
      { rate: 0.05, amountMinor: 94_900 },
      { rate: 0.1, amountMinor: 89_900 },
      { rate: 0.15, amountMinor: 84_900 },
      { rate: 0.2, amountMinor: 79_900 },
      { rate: 0.3, amountMinor: 69_900 },
    ]);
    // Fiyat yakında yükseltildi: küçük indirimler gerçek indirim değil.
    expect(offerPresets(100_000, { min: 40_000, max: 76_000 }).map((p) => p.rate)).toEqual([0.3]);
  });
  it('küçük fiyatta aynı tutar tekrarlanmaz', () => {
    expect(offerPresets(300, { min: 150, max: 285 })).toEqual([{ rate: 0.05, amountMinor: 200 }]);
  });
});
