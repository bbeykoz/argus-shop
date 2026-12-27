import { describe, expect, it } from 'vitest';
import {
  discountCap,
  normalizeCouponCode,
  splitDiscount,
  type CouponRule,
  type DiscountLine,
} from './coupons.js';
import { getMarketConfig } from './markets.js';

const rule = (over: Partial<CouponRule> = {}): CouponRule => ({
  kind: 'FIXED',
  amountMinor: 5_000,
  percentBps: null,
  maxDiscountMinor: null,
  minBasketMinor: 0,
  ...over,
});
const percent = (percentBps: number, over: Partial<CouponRule> = {}) =>
  rule({ kind: 'PERCENT', amountMinor: null, percentBps, ...over });
const line = (itemMinor: number, capMinor = itemMinor): DiscountLine => ({ itemMinor, capMinor });

describe('splitDiscount', () => {
  it('sabit tutarı satırlara orantılı böler; toplam kuruşu kuruşuna tutar', () => {
    expect(splitDiscount(rule(), [line(30_000), line(10_000)])).toEqual({
      ok: true,
      totalMinor: 5_000,
      lines: [3_750, 1_250],
    });
    const uneven = splitDiscount(rule({ amountMinor: 100 }), [
      line(1_000),
      line(1_000),
      line(1_000),
    ]);
    expect(uneven).toEqual({ ok: true, totalMinor: 100, lines: [34, 33, 33] });
  });

  it('yüzde indirimi aşağı yuvarlar ve üst sınırda durur', () => {
    expect(splitDiscount(percent(1_000), [line(999)])).toMatchObject({ totalMinor: 99 });
    expect(
      splitDiscount(percent(5_000, { maxDiscountMinor: 2_000 }), [line(100_000)]),
    ).toMatchObject({ totalMinor: 2_000 });
  });

  it('alt sınırın altında eksik tutarı söyler; sınırda geçerlidir', () => {
    const min = rule({ minBasketMinor: 100_000 });
    expect(splitDiscount(min, [line(60_000), line(30_000)])).toEqual({
      ok: false,
      reason: 'minBasket',
      missingMinor: 10_000,
    });
    expect(splitDiscount(min, [line(100_000)]).ok).toBe(true);
  });

  it('hiçbir satır kendi sınırını, toplam sınırların toplamını aşmaz', () => {
    const lines = [line(100_000, 7), line(50_000, 0), line(20_000, 5)];
    const result = splitDiscount(rule(), lines);
    expect(result).toEqual({ ok: true, totalMinor: 12, lines: [7, 0, 5] });
    const part = splitDiscount(rule({ amountMinor: 11 }), lines);
    expect(part.ok && part.lines.every((share, i) => share <= lines[i]!.capMinor)).toBe(true);
    expect(part.ok && part.lines.reduce((a, b) => a + b, 0)).toBe(11);
  });

  it('yapılacak indirim yoksa kupon geçmez', () => {
    expect(splitDiscount(rule(), [line(10_000, 0)])).toMatchObject({ ok: false, reason: 'none' });
    expect(splitDiscount(rule(), [])).toMatchObject({ ok: false, reason: 'none' });
  });
});

describe('discountCap', () => {
  it('platform kuponu komisyonla, mağaza kuponu fiyatın payıyla sınırlı', () => {
    const config = { maxStoreShareBps: 7_000 };
    const input = { itemMinor: 100_000, commissionMinor: 5_000 };
    expect(discountCap('PLATFORM', input, config)).toBe(5_000);
    expect(discountCap('STORE', input, config)).toBe(70_000);
  });
});

describe('kupon kodu', () => {
  it('küçük harf, boşluk ve tire düzeltilir; başka karakter reddedilir', () => {
    expect(normalizeCouponCode(' yaz-50 tl')).toBe('YAZ50TL');
    expect(normalizeCouponCode('yaz')).toBeNull();
    expect(normalizeCouponCode('ŞENLİK50')).toBeNull();
    expect(normalizeCouponCode('A'.repeat(21))).toBeNull();
  });
});

describe('davet ödülü', () => {
  it('en az sepette ödülün tamamı platform komisyonundan karşılanır', () => {
    for (const market of ['TR', 'BG'] as const) {
      const { invites, payments } = getMarketConfig(market);
      const commission = (invites.minBasketMinor * payments.fees.sellerCommissionBps) / 10_000;
      expect(commission).toBeGreaterThanOrEqual(invites.rewardMinor);
    }
  });
});
