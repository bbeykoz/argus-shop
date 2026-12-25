import { encodeId, type Market } from '@argus/types';
import type { CheckoutGroup, GroupPayment, Order, Payment } from '../generated/prisma/client.js';
import { orderSummary } from '../orders/order-view.js';

export type CheckoutStatus =
  'PENDING' | 'PROCESSING' | 'PAID' | 'PARTIAL' | 'REFUNDED' | 'CANCELLED' | 'EXPIRED';

/** Ödeme denemesi ve sipariş payları; en yenisi başta. */
export type CheckoutAttempt = Pick<GroupPayment, 'status'> & {
  readonly payments: readonly Pick<Payment, 'orderId' | 'amountMinor' | 'late'>[];
};

const sum = (rows: readonly bigint[]) => rows.reduce((total, minor) => total + minor, 0n);
const waiting = (order: Pick<Order, 'status'>) => order.status === 'PENDING_PAYMENT';

/** Grubun ödenmemiş siparişlerinin toplamı (yeniden ödemede tahsil edilecek tutar). */
export const pendingTotal = (orders: readonly Pick<Order, 'status' | 'buyerTotalMinor'>[]) =>
  sum(orders.filter(waiting).map((order) => order.buyerTotalMinor));

/**
 * Alıcının parasının durumu siparişlerden ve ödeme denemelerinden hesaplanır (saklanmaz). Tutar
 * gerçekten çekilen veya çekilecek tutardır; geç ya da ikinci kez alınan para `refundMinor`dır.
 */
export function checkoutSummary(
  group: Pick<CheckoutGroup, 'paymentDeadline' | 'totalMinor'>,
  orders: readonly Pick<Order, 'id' | 'status' | 'paidAt' | 'cancelledAt' | 'buyerTotalMinor'>[],
  attempts: readonly CheckoutAttempt[],
  now: Date,
) {
  const shares = attempts.filter((a) => a.status === 'SUCCEEDED').flatMap((a) => a.payments);
  const collected = new Set(shares.map((share) => share.orderId));
  const refundMinor = sum(shares.filter((s) => s.late).map((s) => s.amountMinor));
  const paid = orders.filter((order) => order.paidAt !== null);
  const paidMinor = sum(paid.map((order) => order.buyerTotalMinor));
  // Ödenmeden ayrılan siparişler (ör. satıcının kuruluş kaydı kapandı): paraları hiç çekilmedi.
  const removed = orders.filter(
    (order) => order.status === 'CANCELLED' && !order.paidAt && !collected.has(order.id),
  ).length;
  const view = (status: CheckoutStatus, totalMinor: bigint) => ({
    status,
    totalMinor,
    refundMinor,
    /** Son deneme reddedildi, alıcı yeniden ödeyebilir. */
    declined: status === 'PENDING' && attempts[0]?.status === 'FAILED',
    removed: status === 'PENDING' || status === 'PAID' ? removed : 0,
  });

  // Tahsil edildi, siparişe henüz işlenmedi: süre dolsa da "para çekilmedi" denmez.
  if (orders.some((order) => waiting(order) && collected.has(order.id))) {
    return view('PROCESSING', paidMinor + pendingTotal(orders));
  }
  if (orders.some(waiting) && group.paymentDeadline > now) {
    return view('PENDING', pendingTotal(orders));
  }
  if (paid.length > 0) {
    return view(paid.length + removed === orders.length ? 'PAID' : 'PARTIAL', paidMinor);
  }
  if (refundMinor > 0n) return view('REFUNDED', refundMinor);
  // Süre dolmadan kapandı: alıcı vazgeçti (veya satıcının hesabı kapandı).
  const early = orders.every((o) => o.cancelledAt && o.cancelledAt < group.paymentDeadline);
  return view(early ? 'CANCELLED' : 'EXPIRED', group.totalMinor);
}

export function checkoutView(
  market: Market,
  group: CheckoutGroup,
  orders: readonly Order[],
  attempts: readonly CheckoutAttempt[],
  now: Date,
) {
  const summary = checkoutSummary(group, orders, attempts, now);
  const money = (minor: bigint) => ({ amountMinor: Number(minor), currency: group.currency });
  return {
    id: encodeId(market, group.id),
    status: summary.status,
    declined: summary.declined,
    /** Ödenmeden ayrılan ürün sayısı; toplam onlarsızdır. */
    removed: summary.removed,
    total: money(summary.totalMinor),
    /** Kartına geri gönderilen tutar (geç veya çift ödeme). */
    refund: summary.refundMinor > 0n ? money(summary.refundMinor) : null,
    deadline: group.paymentDeadline.toISOString(),
    orders: orders.map((order) => orderSummary(market, order, 'buyer', now)),
  };
}
