import { money } from '@argus/types';
import { describe, expect, it } from 'vitest';
import { checkoutFulfillments, depositBounds, isDepositCategory, quoteDeposit } from './deposit.js';
import { getMarketConfig } from './markets.js';
import { depositSchema } from './schema.js';

const tr = getMarketConfig('TR').deposit;
const bg = getMarketConfig('BG').deposit;
const TRY = (n: number) => money(n, 'TRY');
const EUR = (n: number) => money(n, 'EUR');

describe('isDepositCategory', () => {
  it('araç ve emlak ile alt kategorileri kaporalı, diğerleri değil', () => {
    expect(isDepositCategory(tr, ['vehicles', 'vehicles.cars'])).toBe(true);
    expect(isDepositCategory(bg, ['realEstate'])).toBe(true);
    expect(isDepositCategory(tr, ['parts', 'parts.vehicles'])).toBe(false);
    expect(isDepositCategory(tr, [])).toBe(false);
  });

  it('kapora kapalıysa hiçbir kategori kaporalı değil', () => {
    expect(isDepositCategory({ ...tr, enabled: false }, ['vehicles'])).toBe(false);
  });
});

describe('depositBounds', () => {
  it('oran sınırları: 1.000.000 ₺ araçta %1–%10', () => {
    expect(depositBounds(tr, TRY(100_000_000))).toEqual({
      minMinor: 1_000_000,
      maxMinor: 10_000_000,
    });
  });

  it('mutlak üst sınır oranı keser', () => {
    expect(depositBounds(tr, TRY(10_000_000_000))).toEqual({
      minMinor: 25_000_000,
      maxMinor: 25_000_000,
    });
    expect(depositBounds(bg, EUR(50_000_000))?.maxMinor).toBe(1_250_000);
  });

  it('mutlak alt sınır oranı yükseltir; fiyat çok düşükse kapora yok', () => {
    expect(depositBounds(tr, TRY(5_000_000))).toEqual({ minMinor: 100_000, maxMinor: 500_000 });
    expect(depositBounds(tr, TRY(900_000))).toBeNull();
  });
});

describe('quoteDeposit', () => {
  it('alıcı kapora + sabit hizmet bedeli öder, satıcıya kaporanın tamamı geçer', () => {
    expect(quoteDeposit(tr, TRY(2_000_000))).toEqual({
      item: TRY(2_000_000),
      multiBuy: TRY(0),
      discount: TRY(0),
      discountSource: null,
      shipping: TRY(0),
      shippingPayer: 'BUYER',
      buyerServiceFee: TRY(25_000),
      buyerTotal: TRY(2_025_000),
      sellerCommission: TRY(0),
      sellerShipping: TRY(0),
      sellerNet: TRY(2_000_000),
    });
    expect(quoteDeposit(bg, EUR(100_000)).buyerTotal).toEqual(EUR(101_500));
  });
});

describe('depositSchema', () => {
  it('ters sınırları reddeder', () => {
    expect(depositSchema.safeParse({ ...tr, minBps: 2_000, maxBps: 1_000 }).success).toBe(false);
    expect(
      depositSchema.safeParse({ ...tr, appointmentDays: 40, maxAppointmentDays: 30 }).success,
    ).toBe(false);
    expect(depositSchema.safeParse(tr).success).toBe(true);
  });
});

describe('checkoutFulfillments', () => {
  const trConfig = getMarketConfig('TR');
  const bgConfig = getMarketConfig('BG');
  const of = (
    delivery: string[],
    categoryKeys: string[] = ['fashion'],
    deposit: unknown = null,
  ) => ({
    delivery,
    categoryKeys,
    deposit,
  });

  it('ilanın teslim şekilleri; kapıda ödeme yalnızca kargolu ilanda ve markette açıksa', () => {
    expect(checkoutFulfillments(of(['SHIPPING', 'PICKUP']), trConfig)).toEqual([
      'SHIPPING',
      'PICKUP',
    ]);
    expect(checkoutFulfillments(of(['SHIPPING']), bgConfig)).toEqual([
      'SHIPPING',
      'CASH_ON_DELIVERY',
    ]);
    expect(checkoutFulfillments(of(['PICKUP']), bgConfig)).toEqual(['PICKUP']);
    expect(checkoutFulfillments(of(['DIGITAL']), bgConfig)).toEqual(['DIGITAL']);
  });

  it('araç ve emlakta yalnızca kapora, satıcı girdiyse', () => {
    const cars = ['vehicles', 'vehicles.cars'];
    expect(checkoutFulfillments(of(['PICKUP'], cars), trConfig)).toEqual([]);
    expect(checkoutFulfillments(of([], cars, { amountMinor: 1 }), trConfig)).toEqual(['DEPOSIT']);
    expect(checkoutFulfillments(of([], ['realEstate'], { amountMinor: 1 }), bgConfig)).toEqual([
      'DEPOSIT',
    ]);
  });
});
