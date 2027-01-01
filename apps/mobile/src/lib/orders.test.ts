import type { OrderAction, OrderSummary } from './api/order-types';
import { actKinds, needsSite } from './orders';

const money = { amountMinor: 0, currency: 'TRY' as const };

function order(overrides: Partial<OrderSummary> = {}): OrderSummary {
  return {
    id: 'tr_00000000-0000-4000-8000-000000000001',
    role: 'buyer',
    status: 'PAID',
    fulfillment: 'SHIPPING',
    quantity: 1,
    digital: null,
    listing: { id: 'l1', title: 'Bisiklet' },
    appointment: null,
    amounts: {
      item: money,
      multiBuy: money,
      shipping: money,
      shippingPayer: 'BUYER',
      buyerServiceFee: money,
      buyerTotal: money,
      sellerCommission: money,
      sellerShipping: money,
      sellerNet: money,
    },
    deadlines: { payment: 'P', ship: 'S', autoRefund: 'R', approve: 'A' },
    paidAt: null,
    shippedAt: null,
    deliveredAt: null,
    completedAt: null,
    cancelledAt: null,
    createdAt: '2026-12-01T10:00:00.000Z',
    actions: [],
    payoutReview: false,
    ...overrides,
  };
}

describe('orders', () => {
  it('işlemler: uygulamada olanlar ve sitede olanlar', () => {
    const actions: OrderAction[] = ['approved', 'cancelledByBuyer', 'issueReported'];
    expect(actKinds(order({ actions }))).toEqual(['approve', 'cancel']);
    expect(actKinds(order({ actions, fulfillment: 'DEPOSIT' }))).toEqual([]);
    expect(needsSite(order({ actions }))).toBe(true);
    expect(needsSite(order({ actions: ['approved'] }))).toBe(false);
    expect(needsSite(order({ fulfillment: 'DIGITAL' }))).toBe(true);
  });
});
