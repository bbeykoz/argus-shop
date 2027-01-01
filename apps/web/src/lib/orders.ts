import type { AppointmentKind, Carrier, CouponSource, ParcelSize } from '@argus/config';
import type {
  Currency,
  DigitalDelivery,
  Fulfillment,
  OrderAction,
  OrderRole,
  OrderStatus,
  ShipmentStatus,
} from '@argus/types';
import type { CouponOutcome } from './coupons';
import type { DisputeLink } from './disputes';
import type { MultiBuyProgress } from './multi-buy';

/** Sipariş görünümleri (API `orderSummary` / `detail`, ADR-0032). Tutarlar alt birimde. */

export type {
  DigitalDelivery,
  Fulfillment,
  OrderAction,
  OrderRole,
  OrderStatus,
  ShipmentStatus,
} from '@argus/types';
export {
  activeDeadline,
  CLOSED_STATUSES,
  minutesLeft,
  needsAttention,
  normalizeHandoverCode,
  orderSteps,
  statusTone,
  stepIndex,
  stepKey,
} from '@argus/types';
export { checkoutFulfillments, safeRedirectUrl } from '@argus/config';

/** Dijital siparişin özeti (API `orderSummary.digital`). */
export interface DigitalSummary {
  readonly delivery: DigitalDelivery;
  readonly mediated: boolean;
  readonly codesViewedAt: string | null;
  readonly checklistConfirmedAt: string | null;
  readonly accountSubmittedAt: string | null;
  readonly mediationVerifiedAt: string | null;
  readonly supportAssigned: boolean;
  readonly payout: {
    readonly releaseAt: string | null;
    readonly releasedAt: string | null;
    readonly heldAt: string | null;
  } | null;
}

export interface Money {
  readonly amountMinor: number;
  readonly currency: Currency;
}

export interface OrderAmounts {
  /** Ödenen fiyat; ilk fiyat `item + discount + multiBuy` (`listPrice`). */
  readonly item: Money;
  readonly discount: Money;
  readonly discountSource: CouponSource | null;
  /** Çoklu alım indirimi (ADR-0144). */
  readonly multiBuy: Money;
  readonly shipping: Money;
  readonly shippingPayer: 'BUYER' | 'SELLER';
  readonly buyerServiceFee: Money;
  readonly buyerTotal: Money;
  readonly sellerCommission: Money;
  readonly sellerShipping: Money;
  readonly sellerNet: Money;
}

/** Kapora randevusu (Faz 8h, ADR-0060). */
export interface AppointmentView {
  readonly at: string | null;
  readonly kind: AppointmentKind | null;
  readonly note: string | null;
  readonly changes: number;
}

export interface OrderSummary {
  readonly id: string;
  readonly role: OrderRole;
  /** Sepetten birlikte ödenen sipariş (alıcıya): ödeme grubun sayfasında yapılır. */
  readonly checkoutGroupId: string | null;
  /** Kabul edilen teklifle açıldı (alıcıya). */
  readonly fromOffer: boolean;
  readonly status: OrderStatus;
  readonly fulfillment: Fulfillment;
  readonly quantity: number;
  readonly digital: DigitalSummary | null;
  readonly listing: {
    readonly id: string;
    readonly title: string;
    /** Kapak küçük resmi; yalnızca listede ve ayrıntıda, fotoğraf yoksa boş. */
    readonly cover?: string | null;
  };
  /** Yalnızca kaporada. */
  readonly appointment: AppointmentView | null;
  readonly amounts: OrderAmounts;
  readonly deadlines: {
    readonly payment: string | null;
    readonly ship: string | null;
    readonly autoRefund: string | null;
    readonly approve: string | null;
  };
  readonly paidAt: string | null;
  readonly shippedAt: string | null;
  readonly deliveredAt: string | null;
  readonly completedAt: string | null;
  readonly cancelledAt: string | null;
  readonly createdAt: string;
  readonly actions: readonly OrderAction[];
  /** Satıcıya: tamamlandı ama kazanç güvenlik incelemesinde (ADR-0047). */
  readonly payoutReview: boolean;
}

export interface DeliveryAddressView {
  readonly kind: 'ADDRESS' | 'POINT';
  readonly fullName: string;
  readonly phone: string;
  readonly placeId?: string;
  readonly neighborhood?: string;
  readonly line?: string;
  readonly postalCode?: string;
  readonly carrier?: Carrier;
  readonly pointCode?: string;
}

export interface OrderDetail extends OrderSummary {
  /** Siparişte açılmış uyuşmazlık (ayrıntısı uyuşmazlık sayfasında, Faz 7g). */
  readonly dispute: DisputeLink | null;
  readonly events: readonly {
    readonly event: string;
    readonly from: OrderStatus;
    readonly to: OrderStatus;
    readonly actor: string;
    readonly createdAt: string;
  }[];
  readonly shipment: {
    readonly carrier: Carrier;
    readonly mode: 'PLATFORM' | 'MANUAL';
    readonly status: ShipmentStatus;
    readonly trackingNumber: string | null;
    readonly shipmentCode: string | null;
    readonly labelUrl: string | null;
    readonly events: readonly {
      readonly status: ShipmentStatus;
      readonly location: string | null;
      readonly occurredAt: string;
    }[];
  } | null;
  readonly address: DeliveryAddressView | null;
}

export interface OrderPage {
  readonly items: readonly OrderSummary[];
  readonly nextCursor: string | null;
}

export interface QuoteResult {
  readonly amounts: OrderAmounts;
  /** Yazılan kuponun sonucu; kupon yoksa null. */
  readonly coupon: CouponOutcome | null;
  /** Mağazanın çoklu alım kampanyaları ve bu adetteki durumu. */
  readonly multiBuys: readonly MultiBuyProgress[];
  /** Seçilebilen en çok adet: dijital stok, mağaza stoğu veya 1. */
  readonly maxQuantity: number;
  /** Stoklu mağaza ürünü (giydirme d3): fiziksel üründe adet seçilir. */
  readonly stocked: boolean;
  readonly sellerReady: boolean;
  readonly pointDelivery: { readonly enabled: boolean; readonly carriers: readonly Carrier[] };
  readonly postalCode: { readonly pattern: string; readonly required: boolean };
  /** Dijital ilanda teslim türü ve stok (adet seçimi bunun içinde). */
  readonly digital: {
    readonly delivery: DigitalDelivery;
    readonly available: number;
    readonly maxQuantity: number;
    readonly mediated: boolean;
  } | null;
}

export interface CreatedOrder {
  readonly order: OrderSummary;
  readonly checkout: { readonly paymentId: string; readonly redirectUrl: string } | null;
}

export interface HandoverCode {
  readonly pin: string;
  readonly qr: string;
  readonly attemptsLeft: number;
}

export interface DevPaymentSession {
  readonly market: string;
  readonly status: 'PENDING' | 'SUCCEEDED' | 'FAILED';
  readonly amount: Money;
  readonly listingTitle: string;
  /** Sipariş veya sepet ödemesi, doping alımı (Faz 8e) ya da mağaza aboneliği (Faz 8f). */
  readonly purpose: 'order' | 'cart' | 'promotion' | 'store';
  readonly orderId: string | null;
  readonly orderStatus: OrderStatus | null;
  /** Sepet ödemesinde birlikte ödenen siparişler. */
  readonly groupId: string | null;
  /** Doping alımında ilan (öne çıkarma sayfasına dönüş). */
  readonly listingId: string | null;
}

/** Geliştirme ödeme sayfasında sonuç seçilebilir mi. */
export const devPaymentPending = (session: DevPaymentSession) =>
  session.status === 'PENDING' &&
  (session.purpose !== 'order' || session.orderStatus === 'PENDING_PAYMENT');

export type { ParcelSize };

/** Herkese açık kimlik (`tr_<uuid>`). */
export const PUBLIC_ID = /^[a-z]{2}_[0-9a-f-]{36}$/;
