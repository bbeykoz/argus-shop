import {
  discountCap,
  normalizeCouponCode,
  splitDiscount,
  type CouponKind,
  type CouponSource,
} from '@argus/config';
import type { Money, OrderAmounts } from './orders';

/** İndirim kuponları (API `/v1/coupons`, `/v1/me/coupons`; rakip 2, ADR-0119). */

export interface CouponView {
  readonly code: string;
  readonly source: CouponSource;
  readonly kind: CouponKind;
  readonly amount: Money | null;
  readonly percentBps: number | null;
  readonly maxDiscount: Money | null;
  readonly minBasket: Money;
  readonly endsAt: string;
  /** Yalnızca bu kullanıcının kuponu (davet ödülü). */
  readonly personal: boolean;
  readonly store: { readonly slug: string; readonly name: string } | null;
}

export type CouponState = 'ACTIVE' | 'ENDED' | 'SOLD_OUT' | 'DISABLED';

export interface ManagedCoupon extends CouponView {
  readonly id: string;
  readonly listed: boolean;
  readonly usageLimit: number | null;
  readonly used: number;
  /** Bugüne kadar verilen toplam indirim. */
  readonly given: Money;
  readonly state: CouponState;
  readonly createdAt: string;
}

export interface StoreCoupons {
  readonly enabled: boolean;
  readonly limits: {
    readonly maxActive: number;
    readonly maxShareBps: number;
    readonly maxDays: number;
  };
  readonly items: readonly ManagedCoupon[];
}

/** Yazılan kuponun sonucu: indirim ya da geçmeme nedeni (çeviri anahtarı). */
export type CouponOutcome =
  | {
      readonly code: string;
      readonly discount: Money;
      readonly error: null;
      readonly missing: null;
    }
  | {
      readonly code: string;
      readonly discount: null;
      readonly error: string;
      readonly missing: Money | null;
    };

/** Adresteki `?coupon=`; biçimi bozuksa yok sayılır. */
export const couponParam = (value: string | readonly string[] | undefined): string | undefined =>
  (typeof value === 'string' && normalizeCouponCode(value)) || undefined;

/** İndirimlerden önceki fiyat. */
export const listPrice = ({
  item,
  discount,
  multiBuy,
}: Pick<OrderAmounts, 'item' | 'discount' | 'multiBuy'>): Money => ({
  amountMinor: item.amountMinor + discount.amountMinor + multiBuy.amountMinor,
  currency: item.currency,
});

const ruleOf = (coupon: CouponView) => ({
  kind: coupon.kind,
  amountMinor: coupon.amount?.amountMinor ?? null,
  percentBps: coupon.percentBps,
  maxDiscountMinor: coupon.maxDiscount?.amountMinor ?? null,
  minBasketMinor: coupon.minBasket.amountMinor,
});

/**
 * Ürünün mağaza kuponlarıyla en düşük fiyatı ve kuponu. Yalnızca mağaza kuponu: Argus kuponunun
 * tutarı komisyona bağlıdır, ödeme sayfasında hesaplanır.
 */
export function bestCouponPrice(
  coupons: readonly CouponView[],
  price: Money,
  config: { readonly maxStoreShareBps: number },
): { readonly coupon: CouponView; readonly price: Money } | null {
  const itemMinor = price.amountMinor;
  const line = {
    itemMinor,
    capMinor: discountCap('STORE', { itemMinor, commissionMinor: 0 }, config),
  };
  return (
    coupons
      .filter((coupon) => coupon.source === 'STORE')
      .flatMap((coupon) => {
        const result = splitDiscount(ruleOf(coupon), [line]);
        return result.ok
          ? [{ coupon, price: { ...price, amountMinor: itemMinor - result.totalMinor } }]
          : [];
      })
      .toSorted((a, b) => a.price.amountMinor - b.price.amountMinor)[0] ?? null
  );
}

/** Sepet alt sınırına ne kadar yaklaşıldı (0-100) ve kalan tutar. */
export function couponProgress(coupon: CouponView, basketMinor: number) {
  const { amountMinor: min, currency } = coupon.minBasket;
  const missing = Math.max(0, min - basketMinor);
  return {
    percent: min === 0 ? 100 : Math.min(100, Math.floor((basketMinor * 100) / min)),
    missing: missing > 0 ? { amountMinor: missing, currency } : null,
  };
}

/** Ödeme sayfasında önerilenler: Argus kuponları ve satıcının kuponları, tekrarsız. */
export function couponSuggestions(
  mine: readonly CouponView[],
  ofStore: readonly CouponView[],
): readonly CouponView[] {
  const seen = new Set<string>();
  return [...mine.filter((coupon) => coupon.source === 'PLATFORM'), ...ofStore].filter(
    ({ code }) => !seen.has(code) && Boolean(seen.add(code)),
  );
}
