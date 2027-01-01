import { getMarketConfig, quoteOrder } from '@argus/config';
import { money } from '@argus/types';
import { applyMultiBuys, type MultiBuyTarget, type RunningMultiBuy } from './multi-buy-apply.js';

const { payments } = getMarketConfig('TR');

const rule = (id: string, extra: Partial<RunningMultiBuy> = {}): RunningMultiBuy => ({
  id,
  storeUserId: 'ayse',
  categoryKey: null,
  kind: 'BUY_PAY',
  minQuantity: 3,
  payQuantity: 2,
  percentBps: null,
  ...extra,
});
const target = (
  unitMinor: number,
  extra: Partial<MultiBuyTarget<number>> = {},
): MultiBuyTarget<number> => ({
  sellerId: 'ayse',
  categoryKeys: ['fashion', 'fashion.women'],
  unitMinor,
  quantity: 1,
  // Komisyonu gerçek ücret tablosundan: kalan tutar yetmezse QuoteError atar.
  priced: (multiBuyMinor) =>
    quoteOrder(payments, {
      item: money(unitMinor * (extra.quantity ?? 1), 'TRY'),
      shipping: money(0, 'TRY'),
      shippingPayer: 'BUYER',
      categoryKeys: ['fashion'],
      multiBuyMinor,
    }).item.amountMinor,
  ...extra,
});

describe('applyMultiBuys', () => {
  it('yalnızca o mağazanın uygun satırlarını indirir, kalanı söyler', () => {
    const { lines, progress } = applyMultiBuys(
      [rule('a')],
      [
        target(30_000),
        target(90_000, { sellerId: 'can' }),
        target(30_000, { quantity: 2 }),
        // Teklifle alınan ürün: kampanya saymaz.
        target(10_000, { priced: null }),
      ],
    );
    expect(lines.map((line) => line?.priced ?? null)).toEqual([20_000, null, 40_000, null]);
    expect(progress).toEqual([{ id: 'a', discountMinor: 30_000, units: 3, missing: 0 }]);
  });

  it('eksik sepette indirim yok, kaç ürün kaldığı yazar', () => {
    const { lines, progress } = applyMultiBuys([rule('a')], [target(30_000), target(20_000)]);
    expect(lines).toEqual([null, null]);
    expect(progress).toEqual([{ id: 'a', discountMinor: 0, units: 2, missing: 1 }]);
  });

  it('kategori kampanyası önce gelir; indirilen satır ikinci kampanyaya girmez', () => {
    const rules = [
      rule('genel', { kind: 'QUANTITY', minQuantity: 2, payQuantity: null, percentBps: 1_000 }),
      rule('kadin', { categoryKey: 'fashion.women', minQuantity: 2, payQuantity: 1 }),
    ];
    const other = { categoryKeys: ['home'] };
    const { lines, progress } = applyMultiBuys(rules, [
      target(40_000),
      target(40_000),
      target(50_000, other),
      target(50_000, other),
    ]);
    expect(lines.map((line) => line?.id)).toEqual(['kadin', 'kadin', 'genel', 'genel']);
    expect(progress.map((p) => p.discountMinor)).toEqual([40_000, 10_000]);
  });

  it('kalan tutar komisyonu karşılamıyorsa kampanya uygulanmaz', () => {
    const { lines, progress } = applyMultiBuys(
      [rule('a')],
      [target(30_000), target(30_000), target(1, { quantity: 1, priced: () => quoteTooLow() })],
    );
    expect(lines).toEqual([null, null, null]);
    expect(progress[0]!.discountMinor).toBe(0);
  });
});

/** Gerçek hata: indirim fiyata eşit. */
function quoteTooLow(): number {
  return quoteOrder(payments, {
    item: money(100, 'TRY'),
    shipping: money(0, 'TRY'),
    shippingPayer: 'BUYER',
    categoryKeys: [],
    multiBuyMinor: 100,
  }).item.amountMinor;
}
