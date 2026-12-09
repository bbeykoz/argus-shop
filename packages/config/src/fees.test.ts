import { money } from '@argus/types';
import { describe, expect, it } from 'vitest';
import { feeRuleFor, quoteOrder, QuoteError } from './fees.js';
import { getMarketConfig } from './markets.js';

const tr = getMarketConfig('TR').payments;
const bg = getMarketConfig('BG').payments;
const TRY = (n: number) => money(n, 'TRY');
const EUR = (n: number) => money(n, 'EUR');

describe('quoteOrder', () => {
  it('TR: satıcıdan %5, alıcıdan ek ücret yok; kargo alıcıdan', () => {
    const quote = quoteOrder(tr, {
      item: TRY(250_000),
      shipping: TRY(9_990),
      shippingPayer: 'BUYER',
      categoryKeys: ['fashion', 'fashion.shoes'],
    });
    expect(quote).toMatchObject({
      buyerServiceFee: TRY(0),
      buyerTotal: TRY(259_990),
      sellerCommission: TRY(12_500),
      sellerShipping: TRY(0),
      sellerNet: TRY(237_500),
    });
  });

  it('kargo satıcıdansa hakedişten düşer; alıcı yalnızca ürünü öder', () => {
    const quote = quoteOrder(tr, {
      item: TRY(100_000),
      shipping: TRY(8_000),
      shippingPayer: 'SELLER',
      categoryKeys: [],
    });
    expect(quote.buyerTotal).toEqual(TRY(100_000));
    expect(quote.sellerNet).toEqual(TRY(100_000 - 5_000 - 8_000));
  });

  it('komisyon alt sınırı: BG 0,50 €; satıcıya kalan sıfırsa güvenli ödeme yok', () => {
    expect(
      quoteOrder(bg, { item: EUR(500), shipping: EUR(0), shippingPayer: 'BUYER', categoryKeys: [] })
        .sellerCommission,
    ).toEqual(EUR(50));
    expect(() =>
      quoteOrder(bg, { item: EUR(50), shipping: EUR(0), shippingPayer: 'BUYER', categoryKeys: [] }),
    ).toThrow(QuoteError);
    expect(() =>
      quoteOrder(bg, { item: EUR(0), shipping: EUR(0), shippingPayer: 'BUYER', categoryKeys: [] }),
    ).toThrow(QuoteError);
    expect(() =>
      quoteOrder(tr, {
        item: TRY(100),
        shipping: EUR(0),
        shippingPayer: 'BUYER',
        categoryKeys: [],
      }),
    ).toThrow(QuoteError);
  });

  it('kategori istisnası en yakın atadan; alıcı bedeli oran + sabit; üst sınır', () => {
    const payments = {
      ...tr,
      categoryFees: {
        vehicles: { sellerCommissionBps: 100, sellerCommissionMaxMinor: 200_000 },
        'vehicles.cars': { buyerServiceFeeBps: 50, buyerServiceFeeFixedMinor: 1_000 },
      },
    };
    expect(feeRuleFor(payments, ['vehicles', 'vehicles.cars'])).toMatchObject({
      sellerCommissionBps: 100,
      sellerCommissionMaxMinor: 200_000,
      buyerServiceFeeBps: 50,
    });
    const quote = quoteOrder(payments, {
      item: TRY(50_000_000),
      shipping: TRY(0),
      shippingPayer: 'BUYER',
      categoryKeys: ['vehicles', 'vehicles.cars'],
    });
    expect(quote.sellerCommission).toEqual(TRY(200_000));
    expect(quote.buyerServiceFee).toEqual(TRY(250_000 + 1_000));
    expect(quote.buyerTotal).toEqual(TRY(50_000_000 + 251_000));
  });
});
