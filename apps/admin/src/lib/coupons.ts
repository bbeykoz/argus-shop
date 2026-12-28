import { normalizeCouponCode, PLATFORM_CODE_PREFIX, type CouponSource } from '@argus/config';
import { parseAmountInput } from '@argus/i18n';
import type { Currency, Locale, Money } from '@argus/types';

/** Kuponlar (FINANCE, rakip 2, ADR-0119). */
export type CouponState = 'ACTIVE' | 'ENDED' | 'SOLD_OUT' | 'DISABLED';

export interface AdminCoupon {
  readonly id: string;
  readonly code: string;
  readonly source: CouponSource;
  readonly amount: Money | null;
  readonly percentBps: number | null;
  readonly maxDiscount: Money | null;
  readonly minBasket: Money;
  readonly endsAt: string;
  readonly store: { readonly slug: string; readonly name: string } | null;
  readonly listed: boolean;
  readonly usageLimit: number | null;
  readonly used: number;
  readonly given: Money;
  readonly state: CouponState;
}

export interface CouponPage {
  readonly currency: Currency;
  readonly maxDays: number;
  readonly items: readonly AdminCoupon[];
  readonly hasMore: boolean;
}

export const COUPON_FILTERS = ['PLATFORM', 'STORE'] as const satisfies readonly CouponSource[];

/** Adres satırındaki tür; tanınmayan değer süzmez. */
export const couponSource = (value: string | string[] | undefined): CouponSource | undefined =>
  COUPON_FILTERS.find((source) => source === value);

/** API ve sayfa sorgu dizesi (sayfa dahil). */
export function couponQuery(source: CouponSource | undefined, page: number): string {
  const params = new URLSearchParams();
  if (source) params.set('source', source);
  if (page > 0) params.set('page', String(page));
  const query = params.toString();
  return query ? `?${query}` : '';
}

/** Form alanı → hata metni anahtarı (`admin.coupons.form.errors.*`). */
export type CouponFormErrors = Partial<
  Record<
    'code' | 'value' | 'maxDiscount' | 'minBasket' | 'days' | 'usageLimit',
    'code' | 'value' | 'amount' | 'days' | 'usageLimit'
  >
>;

const whole = (value: string) => (/^\d{1,7}$/.test(value) ? Number(value) : null);

/** Panel formu → API gövdesi. Yüzde tam sayı, tutarlar arayüz dilinin yazımıyla ana birimdir. */
export function parseCouponForm(
  form: FormData,
  currency: Currency,
  locale: Locale,
):
  | { readonly ok: true; readonly body: Record<string, unknown> }
  | { readonly ok: false; readonly fields: CouponFormErrors } {
  const text = (name: string) => String(form.get(name) ?? '').trim();
  const money = (name: string) =>
    text(name) === '' ? 0 : parseAmountInput(text(name), currency, locale);
  const percent = text('kind') === 'PERCENT';
  const code = normalizeCouponCode(text('code'));
  const value = percent ? whole(text('value')) : money('value');
  const maxDiscount = percent ? money('maxDiscount') : 0;
  const minBasket = money('minBasket');
  const days = whole(text('days'));
  const usageLimit = text('usageLimit') ? whole(text('usageLimit')) : undefined;
  const fields: CouponFormErrors = {
    ...(code?.startsWith(PLATFORM_CODE_PREFIX) ? {} : { code: 'code' }),
    ...(value && !(percent && value > 100) ? {} : { value: 'value' }),
    ...(maxDiscount === null ? { maxDiscount: 'amount' } : {}),
    ...(minBasket === null ? { minBasket: 'amount' } : {}),
    ...(days ? {} : { days: 'days' }),
    ...(usageLimit === null || usageLimit === 0 ? { usageLimit: 'usageLimit' } : {}),
  };
  if (Object.keys(fields).length > 0) return { ok: false, fields };
  return {
    ok: true,
    body: {
      code,
      ...(percent
        ? {
            kind: 'PERCENT',
            percentBps: value! * 100,
            ...(maxDiscount ? { maxDiscountMinor: maxDiscount } : {}),
          }
        : { kind: 'FIXED', amountMinor: value }),
      minBasketMinor: minBasket,
      days,
      ...(usageLimit ? { usageLimit } : {}),
      listed: form.get('listed') === 'on',
    },
  };
}
