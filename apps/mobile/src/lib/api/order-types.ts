import type { Carrier } from '@argus/config';
import type { Currency } from '@argus/types';

/** Sipariş görünümleri (API `orderSummary` / `detail`, ADR-0032, ADR-0075). Tutarlar alt birimde. */

export type OrderStatus =
  | 'PENDING_PAYMENT'
  | 'AWAITING_SHIPMENT'
  | 'PAID'
  | 'SHIPPED'
  | 'DELIVERED'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'REFUND_REQUESTED'
  | 'DISPUTED'
  | 'REFUNDED';

export type Fulfillment = 'SHIPPING' | 'PICKUP' | 'CASH_ON_DELIVERY' | 'DIGITAL' | 'DEPOSIT';
export type OrderRole = 'buyer' | 'seller';
export type ShipmentStatus = 'CREATED' | 'ACCEPTED' | 'IN_TRANSIT' | 'DELIVERED' | 'RETURNED';

/** Kullanıcının yapabileceği işlemler (API `orderActions`). */
export type OrderAction =
  | 'pay'
  | 'ship'
  | 'handoverCode'
  | 'handover'
  | 'approved'
  | 'cancelledByBuyer'
  | 'cancelledBySeller'
  | 'issueReported'
  | 'codCancelledByBuyer'
  | 'codCancelledBySeller'
  | 'deliver'
  | 'deliverAccount'
  | 'account'
  | 'checklist'
  | 'recovery'
  | 'codes'
  | 'chat'
  | 'appointment'
  | 'depositForfeited';

export interface Money {
  readonly amountMinor: number;
  readonly currency: Currency;
}

export interface OrderAmounts {
  readonly item: Money;
  readonly shipping: Money;
  readonly shippingPayer: 'BUYER' | 'SELLER';
  readonly buyerServiceFee: Money;
  readonly buyerTotal: Money;
  readonly sellerCommission: Money;
  readonly sellerShipping: Money;
  readonly sellerNet: Money;
}

export interface OrderSummary {
  readonly id: string;
  readonly role: OrderRole;
  readonly status: OrderStatus;
  readonly fulfillment: Fulfillment;
  readonly quantity: number;
  readonly digital: { readonly delivery: 'INSTANT' | 'MANUAL' | 'ACCOUNT' } | null;
  readonly listing: { readonly id: string; readonly title: string };
  readonly appointment: { readonly at: string | null } | null;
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
  readonly dispute: { readonly status: string; readonly outcome: string | null } | null;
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

export interface HandoverCode {
  readonly pin: string;
  readonly qr: string;
  readonly attemptsLeft: number;
}

export interface CheckoutStart {
  readonly paymentId: string;
  readonly redirectUrl: string;
}

export type ShipmentInput =
  | { readonly mode: 'PLATFORM'; readonly carrier: Carrier }
  | { readonly mode: 'MANUAL'; readonly carrier: Carrier; readonly trackingNumber: string };
