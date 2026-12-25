import type { OrderAction } from '@argus/types';
import type { OrderSummary } from './api/order-types';

/**
 * Uygulamaya özgü sipariş yardımcıları (ADR-0075). Ortak kurallar (adımlar, süreler, dikkat
 * isteyen işlemler, elden teslim kodu) `@argus/types` içinde (ADR-0085).
 */
export {
  activeDeadline,
  CLOSED_STATUSES,
  needsAttention,
  normalizeHandoverCode,
  orderSteps,
  statusTone,
  stepKey,
  TRACKING_NUMBER,
  type StatusTone,
} from '@argus/types';
export { safeRedirectUrl } from '@argus/config';

/** Uygulamada yapılan durum işlemleri (hepsi onay ister). */
export type ActKind = 'approve' | 'cancel' | 'abandon';

const ACT: Partial<Record<OrderAction, ActKind>> = {
  approved: 'approve',
  cancelledByBuyer: 'cancel',
  cancelledBySeller: 'cancel',
  codCancelledByBuyer: 'cancel',
  codCancelledBySeller: 'cancel',
};

export function actKinds(order: OrderSummary): ActKind[] {
  // Ödenmemiş siparişten vazgeçme her teslim şeklinde uygulamada (giydirme d5).
  if (order.actions.includes('abandon')) return ['abandon'];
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
