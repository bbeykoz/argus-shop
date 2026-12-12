import { describe, expect, it } from 'vitest';
import {
  devPaymentPending,
  activeDeadline,
  checkoutFulfillments,
  minutesLeft,
  needsAttention,
  normalizeHandoverCode,
  orderSteps,
  safeRedirectUrl,
  statusTone,
  stepIndex,
  type DigitalSummary,
  type OrderSummary,
} from './orders';

const ORDER = 'tr_0193a5b2-7c1e-7f00-8a00-000000000001';

describe('normalizeHandoverCode', () => {
  it('PIN içindeki boşluk ve tireyi atar', () => {
    expect(normalizeHandoverCode(' 123 456 ')).toBe('123456');
    expect(normalizeHandoverCode('123-456')).toBe('123456');
  });

  it('QR içeriğini olduğu gibi kabul eder', () => {
    expect(normalizeHandoverCode(`ARGUS-HO:${ORDER}:123456`)).toBe(`ARGUS-HO:${ORDER}:123456`);
  });

  it('geçersiz girdiyi reddeder', () => {
    expect(normalizeHandoverCode('12345')).toBeNull();
    expect(normalizeHandoverCode('abcdef')).toBeNull();
    expect(normalizeHandoverCode(`ARGUS-HO:${ORDER}:12345`)).toBeNull();
    expect(normalizeHandoverCode('https://example.com')).toBeNull();
  });
});

describe('safeRedirectUrl', () => {
  it('yalnızca http(s)', () => {
    expect(safeRedirectUrl('https://pay.example.com/s/1')).toBe('https://pay.example.com/s/1');
    expect(safeRedirectUrl('http://tr.localhost:3000/tr/dev-payment/x')).toBe(
      'http://tr.localhost:3000/tr/dev-payment/x',
    );
    expect(safeRedirectUrl('javascript:alert(1)')).toBeNull();
    expect(safeRedirectUrl('/relative')).toBeNull();
  });
});

describe('sipariş adımları', () => {
  it('teslim şekline göre', () => {
    expect(orderSteps('SHIPPING')).toHaveLength(5);
    expect(stepIndex('PICKUP', 'PAID')).toBe(1);
    expect(stepIndex('CASH_ON_DELIVERY', 'AWAITING_SHIPMENT')).toBe(0);
    expect(stepIndex('SHIPPING', 'CANCELLED')).toBe(-1);
    expect(orderSteps('DIGITAL')).toEqual(['PENDING_PAYMENT', 'PAID', 'DELIVERED', 'COMPLETED']);
  });

  it('durum rengi', () => {
    expect(statusTone('COMPLETED')).toBe('trust');
    expect(statusTone('PENDING_PAYMENT')).toBe('accent');
    expect(statusTone('CANCELLED')).toBe('neutral');
    expect(statusTone('SHIPPED')).toBe('primary');
  });
});

describe('minutesLeft', () => {
  const now = new Date('2026-12-09T12:00:00Z');
  it('kalan dakika, geçmişte 0', () => {
    expect(minutesLeft('2026-12-09T12:30:59Z', now)).toBe(30);
    expect(minutesLeft('2026-12-09T11:00:00Z', now)).toBe(0);
    expect(minutesLeft(null, now)).toBeNull();
  });
});

describe('checkoutFulfillments', () => {
  it('ilanın teslim şekilleri; kapıda ödeme yalnızca kargolu ilanda ve markette açıksa', () => {
    expect(checkoutFulfillments(['SHIPPING', 'PICKUP'], false)).toEqual(['SHIPPING', 'PICKUP']);
    expect(checkoutFulfillments(['SHIPPING'], true)).toEqual(['SHIPPING', 'CASH_ON_DELIVERY']);
    expect(checkoutFulfillments(['PICKUP'], true)).toEqual(['PICKUP']);
    expect(checkoutFulfillments(['DIGITAL'], true)).toEqual(['DIGITAL']);
  });
});

describe('needsAttention', () => {
  it('iptal tek başına dikkat gerektirmez', () => {
    expect(needsAttention(['cancelledByBuyer'])).toBe(false);
    expect(needsAttention(['approved', 'issueReported'])).toBe(true);
    expect(needsAttention(['ship', 'cancelledBySeller'])).toBe(true);
  });

  it('dijital teslim ve kontrol listesi sırası kullanıcıda', () => {
    expect(needsAttention(['deliver'])).toBe(true);
    expect(needsAttention(['deliverAccount', 'chat'])).toBe(true);
    expect(needsAttention(['checklist', 'account'])).toBe(true);
    expect(needsAttention(['codes', 'chat', 'recovery'])).toBe(false);
  });
});

describe('activeDeadline', () => {
  const DIGITAL: DigitalSummary = {
    delivery: 'ACCOUNT',
    mediated: true,
    codesViewedAt: null,
    checklistConfirmedAt: null,
    accountSubmittedAt: null,
    mediationVerifiedAt: null,
    supportAssigned: false,
    payout: null,
  };
  const order = (patch: Partial<OrderSummary>): OrderSummary =>
    ({
      status: 'PAID',
      fulfillment: 'SHIPPING',
      digital: null,
      deadlines: { payment: null, ship: null, autoRefund: null, approve: null },
      ...patch,
    }) as OrderSummary;

  it('fiziksel: kargolama, elden teslim ve onay süresi', () => {
    expect(
      activeDeadline(
        order({ deadlines: { payment: null, ship: 'S', autoRefund: 'R', approve: null } }),
      ),
    ).toEqual({ key: 'ship', at: 'S' });
    expect(
      activeDeadline(
        order({
          fulfillment: 'PICKUP',
          deadlines: { payment: null, ship: null, autoRefund: 'R', approve: null },
        }),
      ),
    ).toEqual({ key: 'pickup', at: 'R' });
    expect(
      activeDeadline(
        order({
          status: 'DELIVERED',
          deadlines: { payment: null, ship: null, autoRefund: null, approve: 'A' },
        }),
      ),
    ).toEqual({ key: 'approve', at: 'A' });
    expect(activeDeadline(order({ status: 'COMPLETED' }))).toBeNull();
  });

  it('dijital: teslim süresi, aracılı devirde bilgiler iletildikten sonra doğrulama süresi', () => {
    const deadlines = { payment: null, ship: 'S', autoRefund: 'R', approve: null };
    expect(activeDeadline(order({ fulfillment: 'DIGITAL', digital: DIGITAL, deadlines }))).toEqual({
      key: 'digital',
      at: 'S',
    });
    expect(
      activeDeadline(
        order({
          fulfillment: 'DIGITAL',
          digital: { ...DIGITAL, accountSubmittedAt: 'X' },
          deadlines: { payment: null, ship: null, autoRefund: 'V', approve: null },
        }),
      ),
    ).toEqual({ key: 'verify', at: 'V' });
    expect(
      activeDeadline(
        order({
          fulfillment: 'DIGITAL',
          digital: DIGITAL,
          deadlines: { payment: null, ship: null, autoRefund: null, approve: null },
        }),
      ),
    ).toBeNull();
  });
});

describe('devPaymentPending', () => {
  const session = {
    market: 'TR',
    status: 'PENDING' as const,
    amount: { amountMinor: 100, currency: 'TRY' as const },
    listingTitle: '',
    orderId: null,
    orderStatus: null,
    listingId: null,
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
