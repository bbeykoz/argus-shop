import { checkoutSummary, pendingTotal } from './checkout-view.js';

const NOW = new Date('2026-12-25T10:00:00Z');
const later = new Date(NOW.getTime() + 60_000);
const order = (status: string, paid: boolean, minor = 100n, id = `${status}-${minor}`) =>
  ({ id, status, paidAt: paid ? NOW : null, buyerTotalMinor: minor }) as never;
const attempt = (status: string, shares: { orderId: string; late?: boolean }[] = []) =>
  ({
    status,
    payments: shares.map((s) => ({ amountMinor: 100n, late: false, ...s })),
  }) as never;
const group = { paymentDeadline: later, totalMinor: 300n };
const summary = (orders: never[], attempts: never[] = [], paymentDeadline = later) =>
  checkoutSummary({ ...group, paymentDeadline }, orders, attempts, NOW);

describe('checkoutSummary', () => {
  it('beklerken yalnızca ödenmemiş siparişlerin tutarı', () => {
    expect(summary([order('PENDING_PAYMENT', false, 200n), order('CANCELLED', false)])).toEqual({
      status: 'PENDING',
      totalMinor: 200n,
      refundMinor: 0n,
      declined: false,
      removed: 1,
    });
  });

  it('son deneme reddedildiyse söyler; yeni deneme açılınca söylemez', () => {
    const orders = [order('PENDING_PAYMENT', false)];
    expect(summary(orders, [attempt('FAILED')]).declined).toBe(true);
    expect(summary(orders, [attempt('PENDING'), attempt('FAILED')]).declined).toBe(false);
  });

  it('ödenmeyen grup: süre doldu, para çekilmedi', () => {
    for (const orders of [
      [order('PENDING_PAYMENT', false)],
      [order('CANCELLED', false), order('CANCELLED', false)],
    ]) {
      expect(summary(orders, [attempt('PENDING')], NOW)).toMatchObject({
        status: 'EXPIRED',
        totalMinor: 300n,
        refundMinor: 0n,
      });
    }
  });

  it('süre dolmadan kapanan grup: iptal edildi, para çekilmedi', () => {
    const cancelled = { ...(order('CANCELLED', false) as object), cancelledAt: NOW } as never;
    expect(summary([cancelled, cancelled])).toMatchObject({ status: 'CANCELLED', refundMinor: 0n });
    expect(summary([cancelled], [], NOW).status).toBe('EXPIRED');
  });

  it('ödenen siparişlerin toplamı; ödenip sonra iptal edilen de ödenmiştir', () => {
    expect(summary([order('REFUNDED', true, 100n), order('COMPLETED', true, 200n)])).toMatchObject({
      status: 'PAID',
      totalMinor: 300n,
    });
    // Ödemeden önce düşen ürünün parası hiç çekilmedi: toplama ve iadeye girmez.
    expect(summary([order('PAID', true, 200n), order('CANCELLED', false)])).toMatchObject({
      status: 'PAID',
      totalMinor: 200n,
      refundMinor: 0n,
      removed: 1,
    });
  });

  it('eski sayfadan tam tutar ödendi: ayrılan ürünün payı iade edilir', () => {
    const orders = [order('CANCELLED', false, 100n, 'a'), order('PAID', true, 200n, 'b')];
    const old = attempt('SUCCEEDED', [{ orderId: 'a', late: true }, { orderId: 'b' }]);
    expect(summary(orders, [old])).toMatchObject({
      status: 'PARTIAL',
      totalMinor: 200n,
      refundMinor: 100n,
      removed: 0,
    });
  });

  it('geç gelen ödeme: para çekildi ve iade ediliyor', () => {
    const orders = [order('CANCELLED', false, 100n, 'a'), order('CANCELLED', false, 100n, 'b')];
    const late = attempt('SUCCEEDED', [
      { orderId: 'a', late: true },
      { orderId: 'b', late: true },
    ]);
    expect(summary(orders, [late], NOW)).toMatchObject({
      status: 'REFUNDED',
      totalMinor: 200n,
      refundMinor: 200n,
    });
  });

  it('tahsil edildi ama sipariş henüz işlenmedi: süre dolsa da "işleniyor"', () => {
    const orders = [order('PENDING_PAYMENT', false, 100n, 'a'), order('PAID', true, 200n, 'b')];
    const paid = attempt('SUCCEEDED', [{ orderId: 'a' }, { orderId: 'b' }]);
    for (const deadline of [later, NOW]) {
      expect(summary(orders, [paid], deadline)).toMatchObject({
        status: 'PROCESSING',
        totalMinor: 300n,
      });
    }
  });

  it('sepetteki "ödeme bekliyor" tutarı', () => {
    expect(pendingTotal([order('PENDING_PAYMENT', false, 70n), order('PAID', true, 30n)])).toBe(
      70n,
    );
  });
});
