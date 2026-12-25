import { checkoutStatus, checkoutTotal } from './checkout-view.js';

const NOW = new Date('2026-12-25T10:00:00Z');
const later = new Date(NOW.getTime() + 60_000);
const order = (status: string, paid: boolean, minor = 100n) =>
  ({ status, paidAt: paid ? NOW : null, buyerTotalMinor: minor }) as never;

describe('checkoutStatus', () => {
  it.each([
    ['PENDING', later, [order('PENDING_PAYMENT', false), order('CANCELLED', false)]],
    ['EXPIRED', NOW, [order('PENDING_PAYMENT', false)]],
    ['EXPIRED', later, [order('CANCELLED', false), order('CANCELLED', false)]],
    ['PARTIAL', later, [order('PAID', true), order('CANCELLED', false)]],
    // Ödendikten sonra iptal edilen sipariş ödenmiş sayılır.
    ['PAID', later, [order('REFUNDED', true), order('COMPLETED', true)]],
  ] as const)('%s', (expected, paymentDeadline, orders) => {
    expect(checkoutStatus({ paymentDeadline }, orders, NOW)).toBe(expected);
  });

  it('beklerken yalnızca ödenmemiş siparişler, sonra grubun toplamı', () => {
    const group = { totalMinor: 300n, currency: 'TRY' };
    expect(
      checkoutTotal(group, [order('PENDING_PAYMENT', false, 200n), order('CANCELLED', false)]),
    ).toEqual({ amountMinor: 200, currency: 'TRY' });
    expect(checkoutTotal(group, [order('PAID', true, 200n)]).amountMinor).toBe(300);
  });
});
