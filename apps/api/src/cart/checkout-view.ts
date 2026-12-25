import { encodeId, type Market } from '@argus/types';
import type { CheckoutGroup, Order, PaymentStatus } from '../generated/prisma/client.js';
import { orderSummary } from '../orders/order-view.js';

export type CheckoutStatus = 'PENDING' | 'PAID' | 'PARTIAL' | 'EXPIRED';

/** Grubun durumu siparişlerinden hesaplanır (saklanmaz). Ödenip sonra iptal edilen ödenmiştir. */
export function checkoutStatus(
  group: Pick<CheckoutGroup, 'paymentDeadline'>,
  orders: readonly Pick<Order, 'status' | 'paidAt'>[],
  now: Date,
): CheckoutStatus {
  const waiting = orders.some((o) => o.status === 'PENDING_PAYMENT');
  if (waiting && group.paymentDeadline > now) return 'PENDING';
  const paid = orders.filter((o) => o.paidAt !== null).length;
  if (paid === 0) return 'EXPIRED';
  return paid === orders.length ? 'PAID' : 'PARTIAL';
}

/** Ödenecek tutar: beklerken yalnızca ödenmemiş siparişler, sonra grubun toplamı. */
export function checkoutTotal(
  group: Pick<CheckoutGroup, 'totalMinor' | 'currency'>,
  orders: readonly Pick<Order, 'status' | 'buyerTotalMinor'>[],
) {
  const waiting = orders.filter((o) => o.status === 'PENDING_PAYMENT');
  const minor =
    waiting.length > 0 ? waiting.reduce((sum, o) => sum + o.buyerTotalMinor, 0n) : group.totalMinor;
  return { amountMinor: Number(minor), currency: group.currency };
}

export function checkoutView(
  market: Market,
  group: CheckoutGroup,
  orders: readonly Order[],
  now: Date,
  lastPayment: PaymentStatus | null = null,
) {
  const status = checkoutStatus(group, orders, now);
  return {
    id: encodeId(market, group.id),
    status,
    /** Son deneme reddedildi, alıcı yeniden ödeyebilir. */
    declined: status === 'PENDING' && lastPayment === 'FAILED',
    total: checkoutTotal(group, orders),
    deadline: group.paymentDeadline.toISOString(),
    orders: orders.map((order) => orderSummary(market, order, 'buyer', now)),
  };
}
