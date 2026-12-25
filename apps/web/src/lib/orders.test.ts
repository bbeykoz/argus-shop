import { describe, expect, it } from 'vitest';
import { devPaymentPending } from './orders';

describe('devPaymentPending', () => {
  const session = {
    market: 'TR',
    status: 'PENDING' as const,
    amount: { amountMinor: 100, currency: 'TRY' as const },
    listingTitle: '',
    orderId: null,
    orderStatus: null,
    listingId: null,
    groupId: null,
  };

  it('sipariş yalnızca ödeme beklerken; doping ve mağaza aboneliği oturum bekliyorsa', () => {
    expect(devPaymentPending({ ...session, purpose: 'store' })).toBe(true);
    expect(devPaymentPending({ ...session, purpose: 'promotion' })).toBe(true);
    expect(devPaymentPending({ ...session, purpose: 'order' })).toBe(false);
    expect(
      devPaymentPending({ ...session, purpose: 'order', orderStatus: 'PENDING_PAYMENT' }),
    ).toBe(true);
    expect(devPaymentPending({ ...session, purpose: 'store', status: 'SUCCEEDED' })).toBe(false);
  });
});
