import type { OrderAction, OrderSummary } from './api/order-types';
import {
  actKinds,
  activeDeadline,
  needsAttention,
  needsSite,
  normalizeHandoverCode,
  orderSteps,
  safeRedirectUrl,
  statusTone,
  stepKey,
} from './orders';
import { bannerKey, isBlocked, standingOf } from './standing';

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
  it('durum rengi ve adımlar', () => {
    expect(statusTone('COMPLETED')).toBe('trust');
    expect(statusTone('PENDING_PAYMENT')).toBe('accent');
    expect(statusTone('CANCELLED')).toBe('neutral');
    expect(statusTone('SHIPPED')).toBe('primary');
    expect(orderSteps('PICKUP')).toEqual(['PENDING_PAYMENT', 'PAID', 'COMPLETED']);
    expect(orderSteps('CASH_ON_DELIVERY')[0]).toBe('AWAITING_SHIPMENT');
    expect(orderSteps('DEPOSIT')).toHaveLength(4);
    expect(orderSteps('SHIPPING')).toHaveLength(5);
    expect(stepKey('DEPOSIT', 'PAID')).toBe('deposit.PAID');
    expect(stepKey('SHIPPING', 'PAID')).toBe('PAID');
  });

  it('bulunulan aşamanın süresi', () => {
    expect(activeDeadline(order({ status: 'PENDING_PAYMENT' }))).toEqual({
      key: 'payment',
      at: 'P',
    });
    expect(activeDeadline(order({ fulfillment: 'PICKUP' }))).toEqual({ key: 'pickup', at: 'R' });
    expect(activeDeadline(order())).toEqual({ key: 'ship', at: 'S' });
    expect(activeDeadline(order({ status: 'DELIVERED' }))).toEqual({ key: 'approve', at: 'A' });
    expect(activeDeadline(order({ status: 'DELIVERED', fulfillment: 'DEPOSIT' }))?.key).toBe(
      'depositApprove',
    );
    expect(activeDeadline(order({ fulfillment: 'DEPOSIT' }))).toEqual({
      key: 'appointmentDue',
      at: 'R',
    });
    expect(activeDeadline(order({ fulfillment: 'DEPOSIT', appointment: { at: 'X' } }))?.key).toBe(
      'appointment',
    );
    expect(activeDeadline(order({ digital: { delivery: 'MANUAL' } }))?.key).toBe('digital');
    expect(activeDeadline(order({ status: 'COMPLETED' }))).toBeNull();
    expect(
      activeDeadline(
        order({ deadlines: { payment: null, ship: null, autoRefund: null, approve: null } }),
      ),
    ).toBeNull();
  });

  it('işlemler: uygulamada olanlar ve sitede olanlar', () => {
    const actions: OrderAction[] = ['approved', 'cancelledByBuyer', 'issueReported'];
    expect(actKinds(order({ actions }))).toEqual(['approve', 'cancel']);
    expect(actKinds(order({ actions, fulfillment: 'DEPOSIT' }))).toEqual([]);
    expect(needsSite(order({ actions }))).toBe(true);
    expect(needsSite(order({ actions: ['approved'] }))).toBe(false);
    expect(needsSite(order({ fulfillment: 'DIGITAL' }))).toBe(true);
    expect(needsAttention(['pay'])).toBe(true);
    expect(needsAttention(['issueReported'])).toBe(false);
  });

  it('teslim kodu ve yönlendirme adresi', () => {
    expect(normalizeHandoverCode(' 123-456 ')).toBe('123456');
    expect(normalizeHandoverCode('12345')).toBeNull();
    const qr = 'ARGUS-HO:tr_00000000-0000-4000-8000-000000000001:123456';
    expect(normalizeHandoverCode(qr)).toBe(qr);
    expect(safeRedirectUrl('https://pay.example/s/1')).toBe('https://pay.example/s/1');
    expect(safeRedirectUrl('javascript:alert(1)')).toBeNull();
    expect(safeRedirectUrl('bozuk')).toBeNull();
  });
});

describe('standing', () => {
  it('yaptırım ve kapalı işlemler', () => {
    expect(standingOf('ACTIVE')).toBeNull();
    expect(standingOf('RESTRICTED')).toBe('restricted');
    expect(standingOf('SUSPENDED')).toBe('suspended');
    expect(standingOf('BANNED')).toBe('banned');
    expect(isBlocked('ACTIVE', 'publish')).toBe(false);
    expect(isBlocked('RESTRICTED', 'publish')).toBe(true);
    expect(isBlocked('RESTRICTED', 'buy')).toBe(false);
    expect(isBlocked('SUSPENDED', 'buy')).toBe(true);
    expect(bannerKey('banned', '2027-01-01')).toBe('banned');
    expect(bannerKey('restricted', '2027-01-01')).toBe('restricted');
    expect(bannerKey('suspended', null)).toBe('suspendedIndefinite');
  });
});
