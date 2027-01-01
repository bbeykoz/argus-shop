import type { QuoteResult } from '../checkout';
import type { Money, OrderAmounts, OrderSummary } from './order-types';

/** Sepet görünümleri (API `/v1/cart`, `/v1/checkouts`; ADR-0100, ADR-0103). */

export interface CartLine {
  /** Satırın kimliği: aynı ürünün iki bedeni iki satırdır (ADR-0138). */
  readonly ref: string;
  readonly listingId: string;
  /** Seçilen beden veya rengin adı. */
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
    readonly items: readonly CartLine[];
  }[];
  readonly unavailable: readonly CartLine[];
  /** Girişsiz sepette artık yayında olmayan satırların kimlikleri. */
  readonly dropped?: readonly string[];
  /** Ödemesi bekleyen sepetler. */
  readonly pending: readonly {
    readonly id: string;
    readonly total: Money;
    readonly deadline: string;
    readonly count: number;
  }[];
  readonly totals: {
    /** İndirimsiz toplam; indirim ayrı. */
    readonly items: Money;
    /** Çoklu alım indirimi (ADR-0144). */
    readonly multiBuy: Money;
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
