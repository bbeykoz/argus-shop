/**
 * Sipariş kuralları (ADR-0032, ADR-0075, ADR-0085). Web ve mobil aynı kuralları buradan okur:
 * durum rozetleri, ilerleme adımları, bulunulan aşamanın süresi, kullanıcının sırası ve elden
 * teslim kodu. Asıl kurallar API'dedir; bunlar yalnızca gösterim içindir.
 */

export const ORDER_STATUSES = [
  'PENDING_PAYMENT',
  'AWAITING_SHIPMENT',
  'PAID',
  'SHIPPED',
  'DELIVERED',
  'COMPLETED',
  'CANCELLED',
  'REFUND_REQUESTED',
  'DISPUTED',
  'REFUNDED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const FULFILLMENTS = [
  'SHIPPING',
  'PICKUP',
  'CASH_ON_DELIVERY',
  'DIGITAL',
  'DEPOSIT',
] as const;
export type Fulfillment = (typeof FULFILLMENTS)[number];

export type OrderRole = 'buyer' | 'seller';
export type ShipmentStatus = 'CREATED' | 'ACCEPTED' | 'IN_TRANSIT' | 'DELIVERED' | 'RETURNED';

/** Dijital teslim türü (ADR-0037/0039/0040). */
export type DigitalDelivery = 'INSTANT' | 'MANUAL' | 'ACCOUNT';

/** Kullanıcının yapabileceği işlemler (API `orderActions`). */
export type OrderAction =
  | 'pay'
  | 'abandon'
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

/** Kapanmış siparişler (listede soluk). */
export const CLOSED_STATUSES: readonly OrderStatus[] = ['COMPLETED', 'CANCELLED', 'REFUNDED'];

export type StatusTone = 'neutral' | 'trust' | 'accent' | 'primary';

/** Durum rozeti rengi. */
export function statusTone(status: OrderStatus): StatusTone {
  if (status === 'COMPLETED') return 'trust';
  if (status === 'PENDING_PAYMENT' || status === 'DISPUTED' || status === 'REFUND_REQUESTED') {
    return 'accent';
  }
  if (CLOSED_STATUSES.includes(status)) return 'neutral';
  return 'primary';
}

/** İlerleme adımları (teslim şekline göre). */
export function orderSteps(fulfillment: Fulfillment): readonly OrderStatus[] {
  if (fulfillment === 'PICKUP') return ['PENDING_PAYMENT', 'PAID', 'COMPLETED'];
  if (fulfillment === 'CASH_ON_DELIVERY') return ['AWAITING_SHIPMENT', 'SHIPPED', 'COMPLETED'];
  if (fulfillment === 'DIGITAL' || fulfillment === 'DEPOSIT') {
    return ['PENDING_PAYMENT', 'PAID', 'DELIVERED', 'COMPLETED'];
  }
  return ['PENDING_PAYMENT', 'PAID', 'SHIPPED', 'DELIVERED', 'COMPLETED'];
}

/** Adım etiketinin çeviri anahtarı (`orders.step.*`); kaporada randevu adımları. */
export function stepKey(fulfillment: Fulfillment, step: OrderStatus): string {
  return fulfillment === 'DEPOSIT' ? `deposit.${step}` : step;
}

/** Adım dizisinde bulunulan yer; adımlarda olmayan durumda -1. */
export function stepIndex(fulfillment: Fulfillment, status: OrderStatus): number {
  return orderSteps(fulfillment).indexOf(status);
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

/** Kullanıcının sırası: ödeme, kargolama, teslim kodu veya onay bekleniyor. */
export function needsAttention(actions: readonly OrderAction[]): boolean {
  return actions.some((a) => ATTENTION.includes(a));
}

/** `activeDeadline`'ın okuduğu sipariş alanları (web ve mobil görünümlerinin ortak kısmı). */
export interface DeadlineInput {
  readonly status: OrderStatus;
  readonly fulfillment: Fulfillment;
  readonly digital: { readonly accountSubmittedAt?: string | null } | null;
  readonly appointment: { readonly at: string | null } | null;
  readonly deadlines: {
    readonly payment: string | null;
    readonly ship: string | null;
    readonly autoRefund: string | null;
    readonly approve: string | null;
  };
}

/**
 * Bulunulan aşamanın süresi: ödeme, kargolama veya dijital teslim, destek doğrulaması, otomatik
 * iade ya da onay. Anahtar `orders.deadline.<key>.<rol>` çevirisidir.
 */
export function activeDeadline(order: DeadlineInput): { key: string; at: string } | null {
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

/** Kalan süre (dakika, aşağı yuvarlanmış); geçmişse 0. */
export function minutesLeft(deadline: string | null, now: Date): number | null {
  if (!deadline) return null;
  return Math.max(0, Math.floor((new Date(deadline).getTime() - now.getTime()) / 60_000));
}

/** Elden teslim QR içeriğinin öneki: `ARGUS-HO:<sipariş kimliği>:<PIN>`. */
export const HANDOVER_QR_PREFIX = 'ARGUS-HO:';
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

/** Kargo takip numarası (API doğrulamasıyla aynı kural). */
export const TRACKING_NUMBER = /^[A-Za-z0-9-]{6,40}$/;

/**
 * "Güvenli Öde ile Satın Al" düğmesi: satıcı istemişse, ilan yayındaysa, ödeme altyapısı açıksa
 * ve alıcı aynı marketteyse (sınır ötesi satış ileriki faz, CLAUDE.md 6.1). Satıcı kendi
 * ilanında görmez.
 */
export function canSafePay(input: {
  readonly safePayment: boolean;
  readonly status: string;
  readonly paymentsEnabled: boolean;
  readonly listingMarket: string;
  readonly viewerMarket: string;
  readonly isOwner: boolean;
}): boolean {
  return (
    input.safePayment &&
    input.status === 'ACTIVE' &&
    input.paymentsEnabled &&
    input.listingMarket === input.viewerMarket &&
    !input.isOwner
  );
}
