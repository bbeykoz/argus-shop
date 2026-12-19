import type { Fulfillment, OrderAction, OrderStatus, OrderSummary } from './api/order-types';

/**
 * Sipariş yardımcıları (ADR-0075). Web'deki `lib/orders.ts` ile aynı kurallar: ilerleme adımları,
 * bulunulan aşamanın süresi, dikkat isteyen işlemler, elden teslim kodu biçimi.
 */

/** Kapanmış siparişler (listede soluk). */
export const CLOSED_STATUSES: readonly OrderStatus[] = ['COMPLETED', 'CANCELLED', 'REFUNDED'];

export type StatusTone = 'neutral' | 'trust' | 'accent' | 'primary';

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

/**
 * Bulunulan aşamanın süresi. Anahtar `orders.deadline.<key>.<rol>` çevirisidir (web ile aynı).
 */
export function activeDeadline(order: OrderSummary): { key: string; at: string } | null {
  const { status, fulfillment, deadlines, digital } = order;
  if (status === 'PENDING_PAYMENT' && deadlines.payment) {
    return { key: 'payment', at: deadlines.payment };
  }
  if (status === 'PAID' && fulfillment === 'DEPOSIT') {
    if (order.appointment?.at) return { key: 'appointment', at: order.appointment.at };
    return deadlines.autoRefund ? { key: 'appointmentDue', at: deadlines.autoRefund } : null;
  }
  if (status === 'PAID' && fulfillment === 'PICKUP' && deadlines.autoRefund) {
    return { key: 'pickup', at: deadlines.autoRefund };
  }
  if (status === 'PAID' && digital) {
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

/** Uygulamada yapılan durum işlemleri (onay ve iptal onay ister). */
export type ActKind = 'approve' | 'cancel';

const ACT: Partial<Record<OrderAction, ActKind>> = {
  approved: 'approve',
  cancelledByBuyer: 'cancel',
  cancelledBySeller: 'cancel',
  codCancelledByBuyer: 'cancel',
  codCancelledBySeller: 'cancel',
};

export function actKinds(order: OrderSummary): ActKind[] {
  // Kapora ve dijital siparişin onayı ve iptali sitede (randevu, kod ve hesap kuralları).
  if (order.fulfillment === 'DEPOSIT' || order.fulfillment === 'DIGITAL') return [];
  return [...new Set(order.actions.map((a) => ACT[a]).filter((k): k is ActKind => !!k))];
}

/**
 * Sitede yapılan işlemler: uyuşmazlık, dijital teslim, hesap devri, kapora randevusu. Biri varsa
 * ayrıntıda "Sitede devam et" düğmesi gösterilir.
 */
const SITE_ACTIONS: readonly OrderAction[] = [
  'issueReported',
  'deliver',
  'deliverAccount',
  'account',
  'checklist',
  'recovery',
  'codes',
  'chat',
  'appointment',
  'depositForfeited',
];

export function needsSite(order: OrderSummary): boolean {
  return (
    order.fulfillment === 'DIGITAL' ||
    order.fulfillment === 'DEPOSIT' ||
    order.actions.some((a) => SITE_ACTIONS.includes(a))
  );
}

const PIN = /^\d{6}$/;
const QR = /^ARGUS-HO:[a-z]{2}_[0-9a-f-]{36}:\d{6}$/;

/** Elden teslim kodu: 6 haneli PIN (boşluk ve tire yok sayılır) veya QR içeriği; geçersizse null. */
export function normalizeHandoverCode(raw: string): string | null {
  const trimmed = raw.trim();
  if (QR.test(trimmed)) return trimmed;
  const digits = trimmed.replace(/[\s-]/g, '');
  return PIN.test(digits) ? digits : null;
}

/** Ödeme kuruluşu yönlendirmesi yalnızca http(s) adrese; başka şema reddedilir. */
export function safeRedirectUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Kargo takip numarası (API ile aynı kural). */
export const TRACKING = /^[A-Za-z0-9-]{6,40}$/;
