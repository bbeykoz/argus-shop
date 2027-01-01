import { describe, expect, it } from 'vitest';
import { bundleOf, payOptions } from './multi-buy';

const buyPay = (minQuantity: number, payQuantity: number) =>
  ({ kind: 'BUY_PAY', minQuantity, payQuantity, percentBps: null }) as const;

describe('bundleOf', () => {
  it('en ucuz ürün bedava işaretlenir', () => {
    expect(bundleOf(buyPay(3, 2), [20_000, 10_000, 30_000])).toEqual({
      before: 60_000,
      saved: 10_000,
      after: 50_000,
      missing: 0,
      free: new Set([1]),
    });
  });

  it('eksik pakette indirim ve bedava yok', () => {
    expect(bundleOf(buyPay(3, 2), [20_000])).toMatchObject({ saved: 0, missing: 2 });
    expect(bundleOf(buyPay(3, 2), []).free.size).toBe(0);
  });

  it('yüzde kampanyasında hiçbir ürün bedava değildir', () => {
    const rule = {
      kind: 'QUANTITY',
      minQuantity: 2,
      payQuantity: null,
      percentBps: 1_000,
    } as const;
    expect(bundleOf(rule, [10_000, 10_000])).toMatchObject({ after: 18_000, free: new Set() });
  });
});

describe('payOptions', () => {
  it('panel sınırını aşan ödeme adedi seçenek olmaz', () => {
    expect(payOptions(2, 5_000)).toEqual([1]);
    expect(payOptions(3, 5_000)).toEqual([2]);
    expect(payOptions(5, 5_000)).toEqual([3, 4]);
  });
});
