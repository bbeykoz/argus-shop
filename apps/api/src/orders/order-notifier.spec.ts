import { describe, expect, it } from 'vitest';
import type { Order } from '../generated/prisma/client.js';
import { reviewRequested } from './order-notifier.service.js';

const now = new Date('2027-02-01T10:00:00Z');
const completed = { status: 'COMPLETED', completedAt: now } as Order;

describe('reviewRequested (Faz 8i)', () => {
  it('alıcının onayı dışında yeni tamamlanan siparişte çağırır', () => {
    expect(reviewRequested('TR', completed, 'autoApproved', 'SYSTEM', now)).toBe(true);
    expect(reviewRequested('TR', completed, 'codCollected', 'SYSTEM', now)).toBe(true);
    expect(reviewRequested('TR', completed, 'disputeRejected', 'STAFF', now)).toBe(true);
  });

  it('alıcı onayında, kaporadan vazgeçmede ve iadede çağırmaz', () => {
    expect(reviewRequested('TR', completed, 'approved', 'BUYER', now)).toBe(false);
    expect(reviewRequested('TR', completed, 'depositForfeited', 'BUYER', now)).toBe(false);
    const refunded = { status: 'REFUNDED', completedAt: null } as Order;
    expect(reviewRequested('TR', refunded, 'autoRefunded', 'SYSTEM', now)).toBe(false);
  });

  it('tamamlanmış siparişteki sonraki kararda çağırmaz', () => {
    expect(reviewRequested('TR', completed, 'recoverySettled', 'STAFF', now)).toBe(false);
    const old = { status: 'COMPLETED', completedAt: new Date(now.getTime() - 86_400_000) } as Order;
    expect(reviewRequested('TR', old, 'disputeRejected', 'STAFF', now)).toBe(false);
  });
});
