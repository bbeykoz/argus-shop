import { describe, expect, it } from 'vitest';
import {
  addMoney,
  applyBasisPoints,
  CurrencyMismatchError,
  money,
  subtractMoney,
} from './money.js';

describe('money', () => {
  it('tam sayı kuruş kabul eder', () => {
    expect(money(123456, 'TRY')).toEqual({ amountMinor: 123456, currency: 'TRY' });
  });

  it('ondalıklı tutarı reddeder', () => {
    expect(() => money(12.5, 'TRY')).toThrow();
  });

  it('güvenli tam sayı aralığı dışını reddeder', () => {
    expect(() => money(Number.MAX_SAFE_INTEGER + 1, 'EUR')).toThrow();
  });

  it('desteklenmeyen para birimini reddeder', () => {
    // @ts-expect-error — bilinçli olarak geçersiz para birimi
    expect(() => money(100, 'BGN')).toThrow();
  });
});

describe('addMoney / subtractMoney', () => {
  it('aynı para biriminde toplar ve çıkarır', () => {
    expect(addMoney(money(150, 'EUR'), money(250, 'EUR')).amountMinor).toBe(400);
    expect(subtractMoney(money(150, 'EUR'), money(250, 'EUR')).amountMinor).toBe(-100);
  });

  it('farklı para birimlerini karıştırmaz', () => {
    expect(() => addMoney(money(1, 'TRY'), money(1, 'EUR'))).toThrow(CurrencyMismatchError);
    expect(() => subtractMoney(money(1, 'TRY'), money(1, 'EUR'))).toThrow(CurrencyMismatchError);
  });
});

describe('applyBasisPoints', () => {
  it('%7,5 komisyonu doğru hesaplar', () => {
    // 1.000,00 TRY × %7,5 = 75,00 TRY
    expect(applyBasisPoints(money(100_000, 'TRY'), 750).amountMinor).toBe(7_500);
  });

  it('yarım-yukarı yuvarlar', () => {
    // 0,10 × %5 = 0,005 → 0,01
    expect(applyBasisPoints(money(10, 'TRY'), 500).amountMinor).toBe(1);
    // 0,09 × %5 = 0,0045 → 0,00
    expect(applyBasisPoints(money(9, 'TRY'), 500).amountMinor).toBe(0);
  });

  it('negatif tutarlarda sıfırdan uzağa yuvarlar', () => {
    expect(applyBasisPoints(money(-10, 'EUR'), 500).amountMinor).toBe(-1);
  });

  it('tam sayı olmayan oranı reddeder', () => {
    expect(() => applyBasisPoints(money(100, 'EUR'), 7.5)).toThrow(RangeError);
  });

  it('taşmayı reddeder', () => {
    expect(() => applyBasisPoints(money(Number.MAX_SAFE_INTEGER, 'EUR'), 10_000)).toThrow(
      RangeError,
    );
  });
});
