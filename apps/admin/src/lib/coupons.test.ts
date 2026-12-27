import { describe, expect, it } from 'vitest';
import { couponQuery, couponSource, parseCouponForm } from './coupons';

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
};
const FIXED = { kind: 'FIXED', code: 'argus50', value: '50', minBasket: '1.000', days: '30' };

describe('kupon süzgeci', () => {
  it('tanınan türü ve sayfayı adrese yazar', () => {
    expect(couponSource('STORE')).toBe('STORE');
    expect(couponSource('x')).toBeUndefined();
    expect(couponSource(['STORE'])).toBeUndefined();
    expect(couponQuery(undefined, 0)).toBe('');
    expect(couponQuery('PLATFORM', 2)).toBe('?source=PLATFORM&page=2');
  });
});

describe('Argus kuponu formu', () => {
  it('sabit tutarı kuruşa çevirir', () => {
    expect(parseCouponForm(form({ ...FIXED, listed: 'on' }), 'TRY', 'tr')).toEqual({
      ok: true,
      body: {
        code: 'ARGUS50',
        kind: 'FIXED',
        amountMinor: 5_000,
        minBasketMinor: 100_000,
        days: 30,
        listed: true,
      },
    });
  });

  it('yüzdeyi baz puana çevirir, isteğe bağlı alanları ekler', () => {
    expect(
      parseCouponForm(
        form({
          kind: 'PERCENT',
          code: 'ARGUS-10',
          value: '10',
          maxDiscount: '25,50',
          minBasket: '',
          days: '7',
          usageLimit: '100',
        }),
        'EUR',
        'bg',
      ),
    ).toEqual({
      ok: true,
      body: {
        code: 'ARGUS10',
        kind: 'PERCENT',
        percentBps: 1_000,
        maxDiscountMinor: 2_550,
        minBasketMinor: 0,
        days: 7,
        usageLimit: 100,
        listed: false,
      },
    });
  });

  it('hatalı alanları tek tek söyler', () => {
    expect(
      parseCouponForm(
        form({ kind: 'PERCENT', code: 'YAZ20', value: '101', days: '0', usageLimit: '0' }),
        'TRY',
        'tr',
      ),
    ).toEqual({
      ok: false,
      fields: { code: 'code', value: 'value', days: 'days', usageLimit: 'usageLimit' },
    });
    expect(parseCouponForm(form({ ...FIXED, value: '', minBasket: 'x' }), 'TRY', 'tr')).toEqual({
      ok: false,
      fields: { value: 'value', minBasket: 'amount' },
    });
  });
});
