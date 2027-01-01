import { describe, expect, it } from 'vitest';
import {
  multiBuyShareBps,
  splitMultiBuy,
  type MultiBuyLine,
  type MultiBuyRule,
} from './multi-buy.js';

const buyPay = (minQuantity: number, payQuantity: number): MultiBuyRule => ({
  kind: 'BUY_PAY',
  minQuantity,
  payQuantity,
  percentBps: null,
});
const quantity = (minQuantity: number, percentBps: number): MultiBuyRule => ({
  kind: 'QUANTITY',
  minQuantity,
  payQuantity: null,
  percentBps,
});
const line = (unitMinor: number, count = 1): MultiBuyLine => ({ unitMinor, quantity: count });

describe('splitMultiBuy: N al M öde', () => {
  it('en ucuz ürün bedava; indirim satırlara fiyatla orantılı yayılır', () => {
    const result = splitMultiBuy(buyPay(3, 2), [line(30_000), line(20_000), line(10_000)]);
    expect(result).toEqual({
      totalMinor: 10_000,
      lines: [5_001, 3_333, 1_666],
      units: 3,
      missing: 0,
    });
  });

  it('pahalıdan ucuza gruplanır: her tam grubun ucuzu bedava, artan ürün tam fiyat', () => {
    const lines = [line(100), line(900), line(200), line(800), line(700), line(300), line(50)];
    const result = splitMultiBuy(buyPay(3, 2), lines);
    // Gruplar: 900+800+700 ve 300+200+100; 50'lik ürün dışarıda.
    expect(result.totalMinor).toBe(800);
    expect(result.lines[6]).toBe(0);
    expect(result.missing).toBe(2);
  });

  it('aynı üründen çok adet de sayılır', () => {
    expect(splitMultiBuy(buyPay(3, 2), [line(5_000, 7)])).toEqual({
      totalMinor: 10_000,
      lines: [10_000],
      units: 7,
      missing: 2,
    });
  });

  it('eksikse indirim yok, kaç ürün kaldığını söyler', () => {
    expect(splitMultiBuy(buyPay(3, 2), [line(5_000, 2)])).toEqual({
      totalMinor: 0,
      lines: [0],
      units: 2,
      missing: 1,
    });
    expect(splitMultiBuy(buyPay(3, 2), []).missing).toBe(3);
  });

  it('kuruşlu tutarda toplam tutar ve hiçbir satır bedavaya düşmez', () => {
    for (const prices of [
      [1, 1, 1],
      [999, 2, 1],
      [33_333, 33_333, 33_334],
      [7, 7, 7],
    ]) {
      const result = splitMultiBuy(
        buyPay(3, 2),
        prices.map((price) => line(price)),
      );
      expect(result.lines.reduce((a, b) => a + b, 0)).toBe(result.totalMinor);
      expect(result.lines.every((cut, i) => cut <= prices[i]!)).toBe(true);
    }
  });
});

describe('splitMultiBuy: N ve üstü', () => {
  it('sınırda başlar, oran aşağı yuvarlanır', () => {
    expect(splitMultiBuy(quantity(3, 1_500), [line(9_999, 2), line(101)])).toEqual({
      totalMinor: 2_999 + 15,
      lines: [2_999, 15],
      units: 3,
      missing: 0,
    });
    expect(splitMultiBuy(quantity(3, 1_500), [line(9_999, 2)])).toMatchObject({
      totalMinor: 0,
      missing: 1,
    });
  });
});

describe('multiBuyShareBps', () => {
  it('indirimin fiyata en yüksek payı', () => {
    expect(multiBuyShareBps(buyPay(3, 2))).toBe(3_334);
    expect(multiBuyShareBps(buyPay(2, 1))).toBe(5_000);
    expect(multiBuyShareBps(quantity(3, 2_000))).toBe(2_000);
  });
});
