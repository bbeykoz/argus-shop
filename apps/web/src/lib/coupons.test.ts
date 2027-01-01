import { describe, expect, it } from 'vitest';
import {
  bestCouponPrice,
  couponParam,
  couponProgress,
  couponSuggestions,
  listPrice,
  type CouponView,
} from './coupons';

const lira = (amountMinor: number) => ({ amountMinor, currency: 'TRY' as const });
const coupon = (extra: Partial<CouponView> = {}): CouponView => ({
  code: 'AYSE50',
  source: 'STORE',
  kind: 'FIXED',
  amount: lira(5_000),
  percentBps: null,
  maxDiscount: null,
  minBasket: lira(0),
  endsAt: '2027-01-31T00:00:00.000Z',
  personal: false,
  store: { slug: 'ayse', name: 'Ayşe' },
  ...extra,
});
const RULES = { maxStoreShareBps: 7_000 };

describe('kuponlar', () => {
  it('adresteki kod düzeltilir, bozuksa yok sayılır', () => {
    expect(couponParam('ayse-50')).toBe('AYSE50');
    for (const bad of [undefined, '', 'a!', ['AYSE50', 'B']]) {
      expect(couponParam(bad)).toBeUndefined();
    }
  });

  it('ilk fiyat ödenen fiyat ile indirimlerin toplamıdır', () => {
    expect(
      listPrice({ item: lira(85_000), discount: lira(5_000), multiBuy: lira(10_000) }),
    ).toEqual(lira(100_000));
  });

  it('ürünün en düşük kuponlu fiyatı; alt sınırı tutmayan ve Argus kuponu sayılmaz', () => {
    const percent = coupon({ code: 'YUZDE20', kind: 'PERCENT', amount: null, percentBps: 2_000 });
    const far = coupon({ code: 'UZAK', amount: lira(90_000), minBasket: lira(500_000) });
    const platform = coupon({ code: 'ARGUS', source: 'PLATFORM', amount: lira(50_000) });
    const best = bestCouponPrice([coupon(), percent, far, platform], lira(100_000), RULES);
    expect(best).toMatchObject({ coupon: { code: 'YUZDE20' }, price: lira(80_000) });
    expect(bestCouponPrice([far, platform], lira(100_000), RULES)).toBeNull();
  });

  it('alt sınıra kalan tutar ve ilerleme', () => {
    const limited = coupon({ minBasket: lira(50_000) });
    expect(couponProgress(limited, 40_000)).toEqual({ percent: 80, missing: lira(10_000) });
    expect(couponProgress(limited, 60_000)).toEqual({ percent: 100, missing: null });
    expect(couponProgress(coupon(), 0)).toEqual({ percent: 100, missing: null });
  });

  it('öneriler: başka mağazanın kuponu çıkmaz, aynı kod bir kez', () => {
    const platform = coupon({ code: 'ARGUS50', source: 'PLATFORM', store: null });
    const other = coupon({ code: 'BASKA' });
    const codes = couponSuggestions([platform, other, platform], [coupon()]).map((c) => c.code);
    expect(codes).toEqual(['ARGUS50', 'AYSE50']);
  });
});
