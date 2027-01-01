import { getMarketConfig, quoteOrder } from '@argus/config';
import { money } from '@argus/types';
import { applyCoupon, CouponError, type CouponTarget, type CouponValue } from './coupon-apply.js';

const config = getMarketConfig('TR');
const RULES = { maxStoreShareBps: 7_000 };

/** Komisyonu gerçek ücret tablosundan gelen satır. */
function target(itemMinor: number, extra: Partial<CouponTarget> = {}): CouponTarget {
  const input = {
    item: money(itemMinor, 'TRY'),
    shipping: money(0, 'TRY'),
    shippingPayer: 'BUYER' as const,
    categoryKeys: ['fashion'],
  };
  return {
    sellerId: 'ayse',
    offerId: null,
    quote: quoteOrder(config.payments, input),
    discounted: (discount) => quoteOrder(config.payments, { ...input, discount }),
    ...extra,
  };
}

const coupon = (extra: Partial<CouponValue> = {}): CouponValue => ({
  source: 'STORE',
  storeUserId: 'ayse',
  kind: 'FIXED',
  amountMinor: 5_000n,
  percentBps: null,
  maxDiscountMinor: null,
  minBasketMinor: 0n,
  ...extra,
});

const failure = (run: () => unknown): CouponError => {
  try {
    run();
  } catch (error) {
    if (error instanceof CouponError) return error;
    throw error;
  }
  throw new Error('Hata bekleniyordu');
};

describe('applyCoupon', () => {
  it('mağaza kuponu yalnızca o mağazanın ürünlerine bölünür', () => {
    const other = target(100_000, { sellerId: 'can' });
    const result = applyCoupon(coupon(), [target(100_000), other, target(300_000)], RULES);
    expect(result.discountMinor).toBe(5_000);
    expect(result.quotes.map((q) => q.discount.amountMinor)).toEqual([1_250, 0, 3_750]);
    expect(result.quotes[1]).toBe(other.quote);
    expect(result.quotes[0]!.buyerTotal.amountMinor).toBeLessThan(100_000);
  });

  it('Argus kuponu komisyonu aşmaz ve satıcının kazancını değiştirmez', () => {
    const line = target(100_000);
    const { discountMinor, quotes } = applyCoupon(
      coupon({ source: 'PLATFORM', storeUserId: null, amountMinor: 1_000_000n }),
      [line],
      RULES,
    );
    expect(discountMinor).toBe(line.quote.sellerCommission.amountMinor);
    expect(quotes[0]!.sellerCommission.amountMinor).toBe(0);
    expect(quotes[0]!.sellerNet).toEqual(line.quote.sellerNet);
  });

  it('geçmediği siparişte nedenini söyler', () => {
    const cod = target(100_000, { discounted: null });
    expect(failure(() => applyCoupon(coupon(), [cod], RULES)).key).toBe(
      'payment.errors.couponNotForOrder',
    );
    expect(
      failure(() => applyCoupon(coupon({ storeUserId: 'can' }), [target(100_000)], RULES)).key,
    ).toBe('payment.errors.couponOtherStore');
    const offer = target(100_000, { offerId: 'teklif' });
    expect(failure(() => applyCoupon(coupon(), [offer], RULES)).key).toBe(
      'payment.errors.couponNotWithOffer',
    );
    const multiBuy = target(100_000, { multiBuy: true });
    expect(failure(() => applyCoupon(coupon(), [multiBuy], RULES)).key).toBe(
      'payment.errors.couponNotWithMultiBuy',
    );
    const platform = coupon({ source: 'PLATFORM', storeUserId: null, amountMinor: 1_000n });
    expect(applyCoupon(platform, [multiBuy], RULES).discountMinor).toBe(1_000);
    const small = failure(() =>
      applyCoupon(coupon({ minBasketMinor: 150_000n }), [target(100_000)], RULES),
    );
    expect(small.key).toBe('payment.errors.couponMinBasket');
    expect(small.missingMinor).toBe(50_000);
  });

  it('Argus kuponu kabul edilmiş teklifte de geçer', () => {
    const platform = coupon({ source: 'PLATFORM', storeUserId: null, amountMinor: 100n });
    const offer = target(100_000, { offerId: 'teklif' });
    expect(applyCoupon(platform, [offer], RULES).discountMinor).toBe(100);
  });
});
