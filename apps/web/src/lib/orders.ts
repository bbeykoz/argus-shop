import {
  isDepositCategory,
  type AppointmentKind,
  type Carrier,
  type MarketConfig,
  type ParcelSize,
} from '@argus/config';
import type { Currency } from '@argus/types';
import type { DisputeLink } from './disputes';

/** Sipariş görünümleri (API `orderSummary` / `detail`, ADR-0032). Tutarlar alt birimde. */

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

/** Dijital teslim türü (ADR-0037/0039/0040). */
export type DigitalDelivery = 'INSTANT' | 'MANUAL' | 'ACCOUNT';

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
  readonly item: Money;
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
  readonly status: OrderStatus;
  readonly fulfillment: Fulfillment;
  readonly quantity: number;
  readonly digital: DigitalSummary | null;
  readonly listing: { readonly id: string; readonly title: string };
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
  /** Sipariş ödemesi, doping alımı (Faz 8e) veya mağaza aboneliği (Faz 8f). */
  readonly purpose: 'order' | 'promotion' | 'store';
  readonly orderId: string | null;
  readonly orderStatus: OrderStatus | null;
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

/** Kapanmış siparişler (listede soluk). */
export const CLOSED_STATUSES: readonly OrderStatus[] = ['COMPLETED', 'CANCELLED', 'REFUNDED'];

/** Durum rozeti rengi. */
export function statusTone(status: OrderStatus): 'neutral' | 'trust' | 'accent' | 'primary' {
  if (status === 'COMPLETED') return 'trust';
  if (status === 'PENDING_PAYMENT' || status === 'DISPUTED' || status === 'REFUND_REQUESTED') {
    return 'accent';
  }
  if (CLOSED_STATUSES.includes(status)) return 'neutral';
  return 'primary';
}

/** İlerleme adımları (teslim şekline göre); kapanmış siparişte ilerleme çubuğu yok. */
export function orderSteps(fulfillment: Fulfillment): readonly OrderStatus[] {
  if (fulfillment === 'PICKUP') return ['PENDING_PAYMENT', 'PAID', 'COMPLETED'];
  if (fulfillment === 'CASH_ON_DELIVERY') return ['AWAITING_SHIPMENT', 'SHIPPED', 'COMPLETED'];
  if (fulfillment === 'DIGITAL' || fulfillment === 'DEPOSIT') {
    return ['PENDING_PAYMENT', 'PAID', 'DELIVERED', 'COMPLETED'];
  }
  return ['PENDING_PAYMENT', 'PAID', 'SHIPPED', 'DELIVERED', 'COMPLETED'];
}

/** Adım etiketinin çeviri anahtarı (`web.orders.step.*`); kaporada randevu adımları. */
export function stepKey(fulfillment: Fulfillment, step: OrderStatus): string {
  return fulfillment === 'DEPOSIT' ? `deposit.${step}` : step;
}

/** Adım dizisinde bulunulan yer; adımlarda olmayan durumda -1. */
export function stepIndex(fulfillment: Fulfillment, status: OrderStatus): number {
  return orderSteps(fulfillment).indexOf(status);
}

const PIN = /^\d{6}$/;
const QR = /^ARGUS-HO:[a-z]{2}_[0-9a-f-]{36}:\d{6}$/;

/**
 * Elden teslim kodu girdisi: 6 haneli PIN (boşluk ve tire yok sayılır) veya QR içeriği.
 * Geçersizse null.
 */
export function normalizeHandoverCode(raw: string): string | null {
  const trimmed = raw.trim();
  if (QR.test(trimmed)) return trimmed;
  const digits = trimmed.replace(/[\s-]/g, '');
  return PIN.test(digits) ? digits : null;
}

/**
 * Ödeme kuruluşu yönlendirmesi yalnızca http(s) adrese (API'den gelir; kuruluşun sayfası
 * başka alan adında olabilir). Başka şema (`javascript:` vb.) reddedilir.
 */
export function safeRedirectUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Kalan süre (dakika, aşağı yuvarlanmış); geçmişse 0. */
export function minutesLeft(deadline: string | null, now: Date): number | null {
  if (!deadline) return null;
  return Math.max(0, Math.floor((new Date(deadline).getTime() - now.getTime()) / 60_000));
}

/**
 * Ödeme sayfasındaki teslim seçenekleri: ilanın teslim şekilleri; kapıda ödeme markette açıksa
 * kargolu ilanlarda (CLAUDE.md 6.3). Dijital ilan yalnızca platform üzerinden teslim edilir.
 * Kapora kategorisinde (araç, emlak; ADR-0060) yalnızca kapora, o da satıcı girdiyse.
 */
export function checkoutFulfillments(
  listing: {
    readonly delivery: readonly string[];
    readonly deposit: unknown;
    readonly categoryKeys: readonly string[];
  },
  config: Pick<MarketConfig, 'cashOnDelivery' | 'deposit'>,
): Fulfillment[] {
  if (isDepositCategory(config.deposit, listing.categoryKeys)) {
    return listing.deposit ? ['DEPOSIT'] : [];
  }
  const { delivery } = listing;
  const cashOnDelivery = config.cashOnDelivery.enabled;
  if (delivery.includes('DIGITAL')) return ['DIGITAL'];
  const result: Fulfillment[] = [];
  if (delivery.includes('SHIPPING')) result.push('SHIPPING');
  if (delivery.includes('PICKUP')) result.push('PICKUP');
  if (cashOnDelivery && delivery.includes('SHIPPING')) result.push('CASH_ON_DELIVERY');
  return result;
}

const ATTENTION: readonly OrderAction[] = [
  'pay',
  'ship',
  'handover',
  'handoverCode',
  'approved',
  'deliver',
  'deliverAccount',
  'checklist',
  'appointment',
];

/**
 * Bulunulan aşamanın süresi: ödeme, kargolama veya dijital teslim, destek doğrulaması, otomatik
 * iade ya da onay. Anahtar `web.orders.deadline.<key>.<rol>` çevirisidir.
 */
export function activeDeadline(order: OrderSummary): { key: string; at: string } | null {
  const { status, fulfillment, deadlines, digital } = order;
  if (status === 'PENDING_PAYMENT' && deadlines.payment) {
    return { key: 'payment', at: deadlines.payment };
  }
  // Kapora: randevu girilene kadar otomatik iade süresi (satıcı), sonra randevu saati.
  if (status === 'PAID' && fulfillment === 'DEPOSIT') {
    if (order.appointment?.at) return { key: 'appointment', at: order.appointment.at };
    return deadlines.autoRefund ? { key: 'appointmentDue', at: deadlines.autoRefund } : null;
  }
  if (status === 'PAID' && fulfillment === 'PICKUP' && deadlines.autoRefund) {
    return { key: 'pickup', at: deadlines.autoRefund };
  }
  if (status === 'PAID' && digital) {
    // Aracılı devirde bilgiler iletildikten sonra destek doğrulama süresi işler (ADR-0041).
    if (digital.accountSubmittedAt && deadlines.autoRefund) {
      return { key: 'verify', at: deadlines.autoRefund };
    }
    const at = deadlines.ship ?? deadlines.autoRefund;
    return at ? { key: 'digital', at } : null;
  }
  if ((status === 'PAID' || status === 'AWAITING_SHIPMENT') && deadlines.ship) {
    return { key: 'ship', at: deadlines.ship };
  }
  if (status === 'DELIVERED' && deadlines.approve) {
    return { key: fulfillment === 'DEPOSIT' ? 'depositApprove' : 'approve', at: deadlines.approve };
  }
  return null;
}

/** Kullanıcının sırası: ödeme, kargolama, teslim kodu veya onay bekleniyor. */
export function needsAttention(actions: readonly OrderAction[]): boolean {
  return actions.some((a) => ATTENTION.includes(a));
}
