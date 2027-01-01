import { money } from '@argus/types';
import { describe, expect, it } from 'vitest';
import { applyFeeOverrides, feeRuleFor, quoteOrder, QuoteError, withFeeTable } from './fees.js';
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

  it('mağaza kuponu: komisyon indirimli fiyattan, indirimi satıcı karşılar', () => {
    const quote = quoteOrder(tr, {
      item: TRY(100_000),
      shipping: TRY(8_000),
      shippingPayer: 'BUYER',
      categoryKeys: [],
      discount: { source: 'STORE', amountMinor: 20_000 },
    });
    expect(quote).toMatchObject({
      item: TRY(80_000),
      discount: TRY(20_000),
      discountSource: 'STORE',
      buyerTotal: TRY(88_000),
      sellerCommission: TRY(4_000),
      sellerNet: TRY(76_000),
    });
  });

  it('çoklu alım indirimi: satıcı karşılar, kupon kalan fiyata uygulanır', () => {
    const input = {
      item: TRY(120_000),
      shipping: TRY(8_000),
      shippingPayer: 'BUYER' as const,
      categoryKeys: [],
      multiBuyMinor: 20_000,
    };
    expect(quoteOrder(tr, input)).toMatchObject({
      item: TRY(100_000),
      multiBuy: TRY(20_000),
      discount: TRY(0),
      buyerTotal: TRY(108_000),
      sellerCommission: TRY(5_000),
      sellerNet: TRY(95_000),
    });
    // Argus kuponu üstüne biner: satıcının eline geçen değişmez.
    expect(
      quoteOrder(tr, { ...input, discount: { source: 'PLATFORM', amountMinor: 2_000 } }),
    ).toMatchObject({
      item: TRY(98_000),
      multiBuy: TRY(20_000),
      discount: TRY(2_000),
      sellerCommission: TRY(3_000),
      sellerNet: TRY(95_000),
    });
    expect(() => quoteOrder(tr, { ...input, multiBuyMinor: 120_000 })).toThrow(QuoteError);
    expect(() => quoteOrder(tr, { ...input, multiBuyMinor: -1 })).toThrow(QuoteError);
  });

  it('Argus kuponu: satıcının eline geçen değişmez, indirim komisyondan düşer ve onu aşamaz', () => {
    const input = {
      item: TRY(100_000),
      shipping: TRY(8_000),
      shippingPayer: 'BUYER' as const,
      categoryKeys: [],
    };
    const plain = quoteOrder(tr, input);
    const off = (amountMinor: number) =>
      quoteOrder(tr, { ...input, discount: { source: 'PLATFORM', amountMinor } });
    const quote = off(5_000);
    expect(quote).toMatchObject({
      item: TRY(95_000),
      buyerTotal: TRY(103_000),
      sellerCommission: TRY(0),
      sellerNet: plain.sellerNet,
    });
    // Emanetteki tutar yine tam bölünür: satıcı + komisyon + kargo.
    expect(quote.buyerTotal.amountMinor).toBe(
      quote.sellerNet.amountMinor + quote.sellerCommission.amountMinor + quote.shipping.amountMinor,
    );
    expect(() => off(5_001)).toThrow(QuoteError);
    expect(() => off(-1)).toThrow(QuoteError);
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

describe('hesap satışı komisyonu (Faz 6d)', () => {
  const keys = ['digital', 'digital.gameAccount'];
  it('aracısız %6, aracılı %10; diğer dijital kategoriler genel kural', () => {
    expect(feeRuleFor(tr, keys).sellerCommissionBps).toBe(600);
    expect(feeRuleFor(tr, keys, true).sellerCommissionBps).toBe(1_000);
    expect(feeRuleFor(bg, keys, true).sellerCommissionBps).toBe(1_000);
    expect(feeRuleFor(tr, ['digital', 'digital.epin'], true).sellerCommissionBps).toBe(500);
    const quote = quoteOrder(tr, {
      item: TRY(100_000),
      shipping: TRY(0),
      shippingPayer: 'BUYER',
      categoryKeys: keys,
      mediated: true,
    });
    expect(quote.sellerCommission).toEqual(TRY(10_000));
    expect(quote.buyerTotal).toEqual(TRY(100_000));
  });
});

describe('applyFeeOverrides (Faz 6f)', () => {
  it('panel istisnası yapılandırmanın üzerine yazılır; verilmeyen alan yapılandırmadan', () => {
    const table = applyFeeOverrides(tr, [
      { categoryKey: null, mediated: false, rule: { sellerCommissionBps: 450 } },
      { categoryKey: 'digital.gameAccount', mediated: true, rule: { sellerCommissionBps: 1_200 } },
      { categoryKey: 'vehicles', mediated: false, rule: { sellerCommissionMaxMinor: null } },
    ]);
    expect(table.fees).toEqual({ ...tr.fees, sellerCommissionBps: 450 });
    expect(table.mediatedCategoryFees['digital.gameAccount']).toEqual({
      sellerCommissionBps: 1_200,
    });
    expect(table.categoryFees['digital.gameAccount']).toEqual({ sellerCommissionBps: 600 });
    expect(table.categoryFees.vehicles).toEqual({
      ...tr.categoryFees.vehicles,
      sellerCommissionMaxMinor: null,
    });
    // Yapılandırma nesnesi değişmez.
    expect(tr.fees.sellerCommissionBps).toBe(500);
    expect(tr.mediatedCategoryFees['digital.gameAccount']).toEqual({ sellerCommissionBps: 1_000 });

    const payments = withFeeTable(tr, table);
    const keys = ['digital', 'digital.gameAccount'];
    const item = { item: TRY(100_000), shipping: TRY(0), shippingPayer: 'BUYER' as const };
    expect(quoteOrder(payments, { ...item, categoryKeys: ['fashion'] }).sellerCommission).toEqual(
      TRY(4_500),
    );
    expect(
      quoteOrder(payments, { ...item, categoryKeys: keys, mediated: true }).sellerCommission,
    ).toEqual(TRY(12_000));
  });

  it('genel kuralda aracılı istisna yok sayılır', () => {
    const table = applyFeeOverrides(tr, [
      { categoryKey: null, mediated: true, rule: { sellerCommissionBps: 9_000 } },
    ]);
    expect(table.fees).toEqual(tr.fees);
  });
});
