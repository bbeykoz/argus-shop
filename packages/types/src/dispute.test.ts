import { describe, expect, it } from 'vitest';
import {
  disputeReasons,
  evidenceKindOf,
  evidenceRequired,
  needsReturn,
  OPENABLE_DISPUTE_REASONS,
  reasonsFor,
} from './dispute.js';

describe('disputeReasons', () => {
  it('kargodaki siparişte yalnızca "ürün gelmedi"', () => {
    expect(disputeReasons('SHIPPING', 'SHIPPED')).toEqual(['NOT_ARRIVED']);
  });

  it('teslim edilen fiziksel siparişte tüm fiziksel sebepler', () => {
    expect(disputeReasons('SHIPPING', 'DELIVERED')).toContain('DAMAGED');
    expect(disputeReasons('PICKUP', 'COMPLETED')).not.toContain('NOT_WORKING');
    expect(disputeReasons('DEPOSIT', 'DELIVERED')).toEqual([
      'DEAL_NOT_COMPLETED',
      'NOT_AS_DESCRIBED',
    ]);
    expect(evidenceRequired('DEAL_NOT_COMPLETED')).toBe(false);
  });

  it('dijital siparişte dijital sebepler', () => {
    expect(disputeReasons('DIGITAL', 'DELIVERED')).toEqual([
      'NOT_WORKING',
      'NOT_AS_DESCRIBED',
      'MISSING_PARTS',
    ]);
  });
});

describe('uyuşmazlık kuralları', () => {
  it('sistem sebebi alıcıya açık değil', () => {
    expect(OPENABLE_DISPUTE_REASONS).not.toContain('ACCOUNT_RECOVERED');
    expect(reasonsFor('CASH_ON_DELIVERY')).toContain('DAMAGED');
  });

  it('kanıt türü ve iade kargosu', () => {
    expect(evidenceKindOf('image/webp')).toBe('IMAGE');
    expect(evidenceKindOf('video/quicktime')).toBe('VIDEO');
    expect(evidenceKindOf('application/pdf')).toBeNull();
    expect(evidenceRequired('NOT_ARRIVED')).toBe(false);
    expect(needsReturn('SHIPPING', 'DAMAGED')).toBe(true);
    expect(needsReturn('SHIPPING', 'NOT_ARRIVED')).toBe(false);
    expect(needsReturn('DIGITAL', 'NOT_WORKING')).toBe(false);
  });
});
