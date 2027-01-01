import type { CouponOutcome, CouponView } from './coupons';
import type { MultiBuyProgress } from './multi-buy';
import type { Money, OrderAmounts, OrderSummary, QuoteResult } from './orders';

/** Sepet görünümleri (API `/v1/cart`, `/v1/checkouts`; giydirme d2, ADR-0100). */

export interface CartLine {
  /** Satırın kimliği: ilan ya da ilan ve seçeneği (ADR-0138). */
  readonly ref: string;
  readonly listingId: string;
  /** Seçilen beden ve renk ("M, Siyah"); seçeneksiz üründe null. */
  readonly variant: string | null;
  readonly slug: string;
  readonly title: string;
  readonly cover: string | null;
  readonly quantity: number;
  readonly maxQuantity: number;
  readonly fulfillment: 'SHIPPING' | 'DIGITAL' | null;
  readonly price: Money | null;
  readonly addedPrice: Money;
  readonly amounts: OrderAmounts | null;
  /** Alınamama nedeni (çeviri anahtarı); alınabiliyorsa null. */
  readonly reason: string | null;
}

export interface CartView {
  readonly count: number;
  readonly maxItems: number;
  readonly stores: readonly {
    readonly slug: string;
    readonly name: string;
    readonly logoUrl: string | null;
    readonly coupons: readonly CouponView[];
    readonly multiBuys: readonly MultiBuyProgress[];
    readonly items: readonly CartLine[];
  }[];
  readonly unavailable: readonly CartLine[];
  /** Girişsiz sepette artık yayında olmayan ürünlerin kimlikleri. */
  readonly dropped?: readonly string[];
  /** Ödemesi bekleyen sepetler. */
  readonly pending: readonly {
    readonly id: string;
    readonly total: Money;
    readonly deadline: string;
    readonly count: number;
  }[];
  readonly totals: {
    /** İndirimsiz ürün toplamı; indirimler ayrı. */
    readonly items: Money;
    readonly multiBuy: Money;
    readonly discount: Money;
    readonly shipping: Money;
    readonly serviceFee: Money;
    readonly total: Money;
  };
  /** Yazılan kuponun sonucu; kupon yoksa null. */
  readonly coupon: CouponOutcome | null;
  readonly needsAddress: boolean;
  readonly pointDelivery: QuoteResult['pointDelivery'];
  readonly postalCode: QuoteResult['postalCode'];
}

export interface CartCount {
  readonly count: number;
  readonly listingIds: readonly string[];
  /** Satır kimlikleri (`CartLine.ref`). */
  readonly refs: readonly string[];
}

export interface CheckoutGroupView {
  readonly id: string;
  readonly status:
    'PENDING' | 'PROCESSING' | 'PAID' | 'PARTIAL' | 'REFUNDED' | 'CANCELLED' | 'EXPIRED';
  /** Son kart denemesi reddedildi. */
  readonly declined: boolean;
  /** Satıcısı ödeme alamadığı için ödenmeden ayrılan ürün sayısı. */
  readonly removed: number;
  readonly total: Money;
  /** Geç veya ikinci kez alınıp karta geri gönderilen tutar. */
  readonly refund: Money | null;
  readonly deadline: string;
  readonly orders: readonly OrderSummary[];
}

export { priceChange } from '@argus/types';

/** Sepet değişince sayfadaki parçalara (sayaç, düğmeler) duyurulan olay. */
export const CART_EVENT = 'argus:cart';

/** Çıkarılan satır: "Geri al" aynı adetle geri ekler. */
export interface RemovedLine {
  readonly ref: string;
  readonly title: string;
  readonly quantity: number;
}

export interface CartChange {
  readonly count: number;
  /** Eklenen veya çıkarılan satırın kimliği. */
  readonly added?: string;
  readonly removed?: string;
  readonly removedLine?: RemovedLine;
}

/** Sepetteki satırlar, duyurulan değişiklikten sonra. */
export function nextRefs(refs: readonly string[], change: CartChange): readonly string[] {
  const { added, removed } = change;
  if (added && !refs.includes(added)) return [...refs, added];
  return removed ? refs.filter((ref) => ref !== removed) : refs;
}
