import { describe, expect, it } from 'vitest';
import {
  activeDeadline,
  canSafePay,
  minutesLeft,
  needsAttention,
  normalizeHandoverCode,
  orderSteps,
  statusTone,
  stepIndex,
  stepKey,
  TRACKING_NUMBER,
  type DeadlineInput,
} from './order.js';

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
  const DIGITAL = { accountSubmittedAt: null };
  const order = (patch: Partial<DeadlineInput>): DeadlineInput => ({
    status: 'PAID',
    fulfillment: 'SHIPPING',
    digital: null,
    appointment: null,
    deadlines: { payment: null, ship: null, autoRefund: null, approve: null },
    ...patch,
  });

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

  it('kapora: randevu girme süresi, randevu saati, onay süresi', () => {
    const deadlines = { payment: null, ship: null, autoRefund: 'R', approve: null };
    const appointment = { at: null };
    expect(activeDeadline(order({ fulfillment: 'DEPOSIT', deadlines, appointment }))).toEqual({
      key: 'appointmentDue',
      at: 'R',
    });
    expect(
      activeDeadline(
        order({
          fulfillment: 'DEPOSIT',
          deadlines: { ...deadlines, autoRefund: null },
          appointment: { at: 'T' },
        }),
      ),
    ).toEqual({ key: 'appointment', at: 'T' });
    expect(
      activeDeadline(
        order({
          fulfillment: 'DEPOSIT',
          status: 'DELIVERED',
          deadlines: { ...deadlines, approve: 'A' },
          appointment: { at: 'T' },
        }),
      ),
    ).toEqual({ key: 'depositApprove', at: 'A' });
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

describe('stepKey', () => {
  it('kaporada randevu adımları', () => {
    expect(stepKey('DEPOSIT', 'PAID')).toBe('deposit.PAID');
    expect(stepKey('SHIPPING', 'PAID')).toBe('PAID');
  });
});

describe('TRACKING_NUMBER', () => {
  it('harf, rakam ve tire; 6–40 karakter', () => {
    expect(TRACKING_NUMBER.test('AB-123456')).toBe(true);
    expect(TRACKING_NUMBER.test('12345')).toBe(false);
    expect(TRACKING_NUMBER.test('AB 123456')).toBe(false);
  });
});

describe('canSafePay', () => {
  const base = {
    safePayment: true,
    status: 'ACTIVE',
    paymentsEnabled: true,
    listingMarket: 'TR',
    viewerMarket: 'TR',
    isOwner: false,
  };
  it('satıcı istemiş, yayında, ödeme açık, aynı market, kendi ilanı değil', () => {
    expect(canSafePay(base)).toBe(true);
    expect(canSafePay({ ...base, safePayment: false })).toBe(false);
    expect(canSafePay({ ...base, status: 'SOLD' })).toBe(false);
    expect(canSafePay({ ...base, paymentsEnabled: false })).toBe(false);
    expect(canSafePay({ ...base, viewerMarket: 'BG' })).toBe(false);
    expect(canSafePay({ ...base, isOwner: true })).toBe(false);
  });
});
