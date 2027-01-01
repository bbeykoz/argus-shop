import {
  discountCap,
  QuoteError,
  splitDiscount,
  type CouponsConfig,
  type CouponSource,
  type OrderQuote,
} from '@argus/config';
import type { MessageKey } from '@argus/i18n';
import { HttpStatus } from '@nestjs/common';
import { AppException } from '../common/app.exception.js';
import type { Coupon } from '../generated/prisma/client.js';

/** Kupon neden geçmedi. `missingMinor` yalnızca sepet alt sınırına kalan tutardır. */
export class CouponError extends AppException {
  constructor(
    key: MessageKey,
    readonly missingMinor: number | null = null,
  ) {
    super(key, HttpStatus.CONFLICT);
    this.name = 'CouponError';
  }
}

/** Kuponun bakacağı ürün: satın alma koşullarından geçmiş satır. */
export interface CouponTarget {
  readonly sellerId: string;
  readonly offerId: string | null;
  /** Çoklu alım indirimi alan satır (ADR-0144). */
  readonly multiBuy?: boolean;
  readonly quote: OrderQuote;
  /** İndirimli tutarları hesaplar; kapıda ödeme ve kaporada kupon geçmez (null). */
  readonly discounted:
    | ((discount: { readonly source: CouponSource; readonly amountMinor: number }) => OrderQuote)
    | null;
}

/** Siparişle birlikte ayrılacak kupon hakkı. */
export interface CouponUse {
  readonly couponId: string;
  readonly discountMinor: number;
}

export type CouponValue = Pick<
  Coupon,
  | 'source'
  | 'storeUserId'
  | 'kind'
  | 'amountMinor'
  | 'percentBps'
  | 'maxDiscountMinor'
  | 'minBasketMinor'
>;

const minor = (value: bigint | null) => (value === null ? null : Number(value));

/**
 * Kuponu satırlara uygular (ADR-0119): indirim yalnızca kuponun geçtiği ürünlere, sınırlarıyla
 * orantılı bölünür. Geçmediği satırın tutarı değişmez; hiçbirine geçmezse nedeni atılır.
 */
export function applyCoupon(
  coupon: CouponValue,
  targets: readonly CouponTarget[],
  config: Pick<CouponsConfig, 'maxStoreShareBps'>,
): { readonly discountMinor: number; readonly quotes: readonly OrderQuote[] } {
  let eligible = targets.filter((target) => target.discounted !== null);
  if (eligible.length === 0) throw new CouponError('payment.errors.couponNotForOrder');
  if (coupon.source === 'STORE') {
    eligible = eligible.filter((target) => target.sellerId === coupon.storeUserId);
    if (eligible.length === 0) throw new CouponError('payment.errors.couponOtherStore');
    // Teklif zaten satıcının verdiği indirimdir: üstüne mağaza kuponu eklenmez.
    eligible = eligible.filter((target) => target.offerId === null);
    if (eligible.length === 0) throw new CouponError('payment.errors.couponNotWithOffer');
    // Çoklu alım indirimini de mağaza verir: ikisi üst üste binmez, Argus kuponu biner.
    eligible = eligible.filter((target) => !target.multiBuy);
    if (eligible.length === 0) throw new CouponError('payment.errors.couponNotWithMultiBuy');
  }
  const lines = eligible.map(({ quote }) => {
    const itemMinor = quote.item.amountMinor;
    const capMinor = discountCap(
      coupon.source,
      { itemMinor, commissionMinor: quote.sellerCommission.amountMinor },
      config,
    );
    return { itemMinor, capMinor };
  });
  const result = splitDiscount(
    {
      kind: coupon.kind,
      amountMinor: minor(coupon.amountMinor),
      percentBps: coupon.percentBps,
      maxDiscountMinor: minor(coupon.maxDiscountMinor),
      minBasketMinor: Number(coupon.minBasketMinor),
    },
    lines,
  );
  if (!result.ok) {
    throw result.reason === 'minBasket'
      ? new CouponError('payment.errors.couponMinBasket', result.missingMinor)
      : new CouponError('payment.errors.couponNotForOrder');
  }
  const shares = new Map(eligible.map((target, i) => [target, result.lines[i]!]));
  try {
    const quotes = targets.map((target) => {
      const amountMinor = shares.get(target) ?? 0;
      return amountMinor > 0
        ? target.discounted!({ source: coupon.source, amountMinor })
        : target.quote;
    });
    return { discountMinor: result.totalMinor, quotes };
  } catch (error) {
    // İndirimden sonra kalan tutar en az komisyonu karşılamıyor.
    if (error instanceof QuoteError) throw new CouponError('payment.errors.couponNotForOrder');
    throw error;
  }
}
