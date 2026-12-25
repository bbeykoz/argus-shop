import type { Money, OrderAmounts, OrderSummary, QuoteResult } from './orders';

/** Sepet görünümleri (API `/v1/cart`, `/v1/checkouts`; giydirme d2, ADR-0100). */

export interface CartLine {
  readonly listingId: string;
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
    readonly items: readonly CartLine[];
  }[];
  readonly unavailable: readonly CartLine[];
  /** Ödemesi bekleyen sepetler. */
  readonly pending: readonly {
    readonly id: string;
    readonly total: Money;
    readonly deadline: string;
    readonly count: number;
  }[];
  readonly totals: {
    readonly items: Money;
    readonly shipping: Money;
    readonly serviceFee: Money;
    readonly total: Money;
  };
  readonly needsAddress: boolean;
  readonly pointDelivery: QuoteResult['pointDelivery'];
  readonly postalCode: QuoteResult['postalCode'];
}

export interface CartCount {
  readonly count: number;
  readonly listingIds: readonly string[];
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

/** Ürün sepete eklendiğinden beri fiyatı değiştiyse yönü ve farkı. */
export function priceChange(
  line: Pick<CartLine, 'price' | 'addedPrice'>,
): { readonly direction: 'cheaper' | 'pricier'; readonly amount: Money } | null {
  const { price, addedPrice } = line;
  if (!price || price.currency !== addedPrice.currency) return null;
  const difference = price.amountMinor - addedPrice.amountMinor;
  if (difference === 0) return null;
  return {
    direction: difference < 0 ? 'cheaper' : 'pricier',
    amount: { amountMinor: Math.abs(difference), currency: price.currency },
  };
}

/** Sepet değişince sayfadaki parçalara (sayaç, düğmeler) duyurulan olay. */
export const CART_EVENT = 'argus:cart';

export interface CartChange {
  readonly count: number;
  readonly added?: string;
  readonly removed?: string;
}

/** İlanın sepette olma durumu: yalnızca kendi ilanının olayıyla değişir. */
export function nextInCart(current: boolean, listingId: string, change: CartChange): boolean {
  if (change.added === listingId) return true;
  if (change.removed === listingId) return false;
  return current;
}
