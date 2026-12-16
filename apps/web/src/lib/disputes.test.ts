import { describe, expect, it } from 'vitest';
import {
  addressFieldErrors,
  disputeDeadline,
  disputeReasons,
  disputeTimeline,
  disputeTone,
  evidenceMaxBytes,
  evidenceProblem,
  evidenceRequired,
  megabytes,
  WEB_UPLOAD_MAX_BYTES,
  type DisputeView,
} from './disputes';

const MB = 1024 * 1024;
const LIMITS = { max: 10, imageMaxBytes: 10 * MB, videoMaxBytes: 100 * MB };

const view = (patch: Partial<DisputeView> = {}): DisputeView => ({
  reason: 'DAMAGED',
  description: 'Ekran kırık geldi, fotoğraflar ekte.',
  status: 'AWAITING_SELLER',
  outcome: null,
  needsReturn: true,
  responseDeadline: '2026-12-13T10:00:00.000Z',
  sellerStatement: null,
  refund: null,
  returnAddress: null,
  returnDeadline: null,
  returnShipment: null,
  redelivery: null,
  escalation: null,
  decision: null,
  appeal: null,
  returnDeliveredAt: null,
  inspectDeadline: null,
  returnShipping: null,
  outboundShipping: null,
  createdAt: '2026-12-11T10:00:00.000Z',
  respondedAt: null,
  resolvedAt: null,
  evidence: [],
  actions: [],
  ...patch,
});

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

describe('evidence', () => {
  it('"ürün gelmedi" dışında kanıt zorunlu', () => {
    expect(evidenceRequired('NOT_ARRIVED')).toBe(false);
    expect(evidenceRequired('COUNTERFEIT')).toBe(true);
  });

  it('desteklenmeyen türü reddeder', () => {
    expect(evidenceProblem({ type: 'application/pdf', size: 100 }, LIMITS)).toBe('type');
  });

  it('görsel market sınırını, video web sınırını aşamaz', () => {
    expect(evidenceProblem({ type: 'image/png', size: 10 * MB + 1 }, LIMITS)).toBe('size');
    expect(evidenceProblem({ type: 'video/mp4', size: 10 * MB + 1 }, LIMITS)).toBe('size');
    expect(evidenceProblem({ type: 'video/mp4', size: 5 * MB }, LIMITS)).toBeNull();
  });

  it('üst sınır web ile market sınırının küçüğü', () => {
    expect(evidenceMaxBytes('VIDEO', LIMITS)).toBe(WEB_UPLOAD_MAX_BYTES);
    expect(evidenceMaxBytes('IMAGE', { ...LIMITS, imageMaxBytes: 2 * MB })).toBe(2 * MB);
    expect(megabytes(10 * MB)).toBe(10);
  });
});

describe('disputeDeadline', () => {
  it('satıcı yanıtı beklenirken yanıt süresi', () => {
    expect(disputeDeadline(view())).toEqual({
      key: 'AWAITING_SELLER',
      at: '2026-12-13T10:00:00.000Z',
    });
  });

  it('iade kodu alındıysa kargolama süresi gösterilmez', () => {
    const pending = view({ status: 'RETURN_PENDING', returnDeadline: '2026-12-16T10:00:00.000Z' });
    expect(disputeDeadline(pending)?.key).toBe('RETURN_PENDING');
    const shipped = view({
      ...pending,
      returnShipment: {
        carrier: 'yurtici',
        status: 'CREATED',
        shipmentCode: 'ARG123',
        trackingNumber: null,
        labelUrl: null,
      },
    });
    expect(disputeDeadline(shipped)).toBeNull();
  });

  it('karardan sonra itiraz süresi; kapanınca süre yok', () => {
    const decided = view({
      status: 'DECIDED',
      decision: {
        outcome: 'FULL_REFUND',
        refund: null,
        reason: 'Kanıtlar alıcıyı doğruluyor.',
        sendBack: false,
        decidedAt: '2026-12-12T10:00:00.000Z',
        appealDeadline: '2026-12-14T10:00:00.000Z',
        final: false,
      },
    });
    expect(disputeDeadline(decided)).toEqual({ key: 'DECIDED', at: '2026-12-14T10:00:00.000Z' });
    expect(disputeDeadline(view({ status: 'RESOLVED' }))).toBeNull();
  });
});

describe('disputeTimeline', () => {
  it('olayları tarih sırasıyla verir, olmayanları atlar', () => {
    const timeline = disputeTimeline(
      view({
        respondedAt: '2026-12-12T09:00:00.000Z',
        resolvedAt: '2026-12-15T09:00:00.000Z',
        appeal: {
          by: 'SELLER',
          statement: 'Ürün sağlam gönderildi.',
          at: '2026-12-13T09:00:00.000Z',
        },
      }),
    );
    expect(timeline.map((e) => e.event)).toEqual(['opened', 'responded', 'appealed', 'resolved']);
  });
});

describe('disputeTone', () => {
  it('sürerken vurgulu, sonuçta kazanan tarafa olumlu', () => {
    expect(disputeTone({ status: 'IN_ARBITRATION', outcome: null }, 'buyer')).toBe('accent');
    expect(disputeTone({ status: 'RESOLVED', outcome: 'FULL_REFUND' }, 'buyer')).toBe('trust');
    expect(disputeTone({ status: 'RESOLVED', outcome: 'FULL_REFUND' }, 'seller')).toBe('neutral');
    expect(disputeTone({ status: 'RESOLVED', outcome: 'SELLER_FAVOR' }, 'seller')).toBe('trust');
    expect(disputeTone({ status: 'RESOLVED', outcome: 'WITHDRAWN' }, 'seller')).toBe('neutral');
  });
});

describe('addressFieldErrors', () => {
  it('iade adresi hata alanlarını form alanlarına çevirir', () => {
    expect(addressFieldErrors({ 'returnAddress.line': 'Kısa', returnAddress: 'Zorunlu' })).toEqual({
      'address.line': 'Kısa',
      returnAddress: 'Zorunlu',
    });
    expect(addressFieldErrors(undefined)).toBeUndefined();
  });
});
