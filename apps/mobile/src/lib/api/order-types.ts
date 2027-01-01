import type { Carrier } from '@argus/config';
import type {
  Currency,
  DigitalDelivery,
  Fulfillment,
  OrderAction,
  OrderRole,
  OrderStatus,
  ShipmentStatus,
} from '@argus/types';

/** Sipariş görünümleri (API `orderSummary` / `detail`, ADR-0032, ADR-0075). Tutarlar alt birimde. */

export type {
  Fulfillment,
  OrderAction,
  OrderRole,
  OrderStatus,
  ShipmentStatus,
} from '@argus/types';

export interface Money {
  readonly amountMinor: number;
  readonly currency: Currency;
}

export interface OrderAmounts {
  /** Ödenen fiyat; çoklu alım indirimi ayrıca yazılır. */
  readonly item: Money;
  readonly multiBuy: Money;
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
  readonly digital: {
    readonly delivery: DigitalDelivery;
    readonly accountSubmittedAt?: string | null;
  } | null;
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
  /** Sepetle birlikte ödenen siparişin grubu (yalnızca alıcıya); tek siparişte null. */
  readonly checkoutGroupId?: string | null;
  /** Kabul edilen teklifle açıldı (yalnızca alıcıya). */
  readonly fromOffer?: boolean;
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
