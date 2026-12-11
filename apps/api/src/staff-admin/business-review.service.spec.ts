import { describe, expect, it, vi } from 'vitest';
import { rejection } from '../../test/kyc-helpers.js';
import type { AuthUser } from '../auth/auth.types.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { testEnv } from '../test-env.js';
import { BUSINESS_PAGE_SIZE, BusinessReviewService } from './business-review.service.js';

const id = (n: number) => `0193a5b2-7c1e-7f00-8a00-${String(n).padStart(12, '0')}`;
const USER = id(1);
const STAFF = id(2);
const NOW = new Date('2026-12-11T12:00:00Z');
const META = { ip: '127.0.0.1', userAgent: 'vitest' };
const staff: AuthUser = { userId: STAFF, market: 'BG' } as AuthUser;
const pii = new PiiCrypto(testEnv());

function setup(options: { business?: Record<string, unknown> | null; updated?: number } = {}) {
  const business =
    options.business === null
      ? null
      : {
          userId: USER,
          status: 'PENDING',
          taxIdType: 'VKN',
          taxIdEnc: pii.encrypt('TR', '1234567890'),
          legalName: 'Yılmaz Ticaret',
          taxOffice: null,
          vatNumber: null,
          addressLine: 'Moda Cad. 1',
          city: 'İstanbul',
          district: null,
          postalCode: null,
          invoiceEmail: null,
          documentKeys: ['kyc/business/tr/u/a.pdf', 'kyc/business/tr/u/b.png'],
          submittedAt: NOW,
          reviewedAt: null,
          reviewNote: null,
          user: {
            status: 'ACTIVE',
            kycLevel: 2,
            legalNameEnc: pii.encrypt('TR', 'Ayşe Yılmaz'),
            identityVerifiedAt: NOW,
            createdAt: NOW,
            profile: null,
          },
          ...options.business,
        };
  const tx = {
    businessProfile: {
      updateMany: vi.fn(async () => ({ count: options.updated ?? 1 })),
      findUnique: vi.fn(async () => business),
    },
    user: {
      findUniqueOrThrow: vi.fn(async () => ({
        phoneVerifiedAt: NOW,
        identityVerifiedAt: NOW,
        business: { status: 'APPROVED' },
        _count: { bankAccounts: 1 },
      })),
      update: vi.fn(async () => undefined),
    },
  };
  const db = {
    businessProfile: {
      findMany: vi.fn(async () => (business ? [business] : [])),
      findUnique: vi.fn(async () => business),
    },
    $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
  };
  const storage = { createDownload: vi.fn(async (key: string) => `https://s/${key}`) };
  const audit = { record: vi.fn(async () => undefined) };
  const notifications = { notifySafely: vi.fn(async () => undefined) };
  const service = new BusinessReviewService(
    { db: () => db } as never,
    pii,
    storage as never,
    audit as never,
    notifications as never,
  );
  return { service, db, tx, storage, audit, notifications };
}

describe('BusinessReviewService.queue', () => {
  it('bekleyenler en eskiden, kararlar en yeniden', async () => {
    const pending = setup();
    const result = await pending.service.queue('TR', 'PENDING', 1);
    expect(pending.db.businessProfile.findMany.mock.calls[0]).toMatchObject([
      {
        where: { status: 'PENDING' },
        orderBy: [{ submittedAt: 'asc' }, { userId: 'asc' }],
        skip: BUSINESS_PAGE_SIZE,
      },
    ]);
    expect(result).toEqual({
      hasMore: false,
      items: [
        expect.objectContaining({ userId: USER, documentCount: 2, submittedAt: NOW.toISOString() }),
      ],
    });
    const decided = setup();
    await decided.service.queue('TR', 'APPROVED', 0);
    expect(decided.db.businessProfile.findMany.mock.calls[0]).toMatchObject([
      { where: { status: 'APPROVED' }, orderBy: [{ reviewedAt: 'desc' }, { userId: 'asc' }] },
    ]);
  });
});

describe('BusinessReviewService.detail', () => {
  it('vergi numarası açık, belgeler imzalı bağlantıyla; görüntüleme denetlenir', async () => {
    const { service, audit } = setup();
    const detail = await service.detail('TR', USER, staff, META);
    expect(detail).toMatchObject({
      taxId: '1234567890',
      publicId: `tr_${USER}`,
      owner: { verifiedName: 'Ayşe Yılmaz', displayName: null, kycLevel: 2 },
      documents: [
        { index: 0, type: 'pdf', url: 'https://s/kyc/business/tr/u/a.pdf' },
        { index: 1, type: 'png', url: 'https://s/kyc/business/tr/u/b.png' },
      ],
    });
    expect(audit.record).toHaveBeenCalledWith(
      expect.anything(),
      'TR',
      expect.objectContaining({ action: 'kyc.business_viewed', metadata: { actorMarket: 'BG' } }),
    );
  });

  it('taslak, yok veya geçersiz kimlik 404', async () => {
    for (const [business, userId] of [
      [{ status: 'DRAFT' }, USER],
      [null, USER],
      [{}, 'x'],
    ] as const) {
      const { service } = setup({ business });
      expect((await rejection(service.detail('TR', userId, staff, META))).getStatus()).toBe(404);
    }
  });

  it('doğrulanmış ad yoksa null', async () => {
    const { service } = setup({
      business: {
        user: {
          status: 'ACTIVE',
          kycLevel: 1,
          legalNameEnc: null,
          identityVerifiedAt: null,
          createdAt: NOW,
          profile: { displayName: 'Ayşe' },
        },
      },
    });
    await expect(service.detail('TR', USER, staff, META)).resolves.toMatchObject({
      owner: { verifiedName: null, displayName: 'Ayşe', identityVerified: false },
    });
  });
});

describe('BusinessReviewService kararlar', () => {
  it('onay: yalnızca bekleyen, seviye yeniden hesaplanır, bildirim gider', async () => {
    const { service, tx, audit, notifications } = setup();
    await service.approve('TR', USER, staff, META);
    expect(tx.businessProfile.updateMany).toHaveBeenCalledWith({
      where: { userId: USER, status: 'PENDING' },
      data: expect.objectContaining({ status: 'APPROVED', reviewNote: null, reviewedById: STAFF }),
    });
    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: USER },
      data: { kycLevel: 3, type: 'BUSINESS' },
    });
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      'TR',
      expect.objectContaining({
        action: 'kyc.business_approved',
        metadata: expect.objectContaining({ kycLevel: 3 }),
      }),
    );
    expect(notifications.notifySafely).toHaveBeenCalledWith(
      { market: 'TR', userId: USER },
      expect.objectContaining({ type: 'businessReviewed', data: { decision: 'APPROVED' } }),
    );
  });

  it('ret gerekçesi yazılır', async () => {
    const { service, tx, audit } = setup();
    await service.reject('TR', USER, 'Belge okunmuyor, yeniden yükleyin.', staff, META);
    expect(tx.businessProfile.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'REJECTED',
          reviewNote: 'Belge okunmuyor, yeniden yükleyin.',
        }),
      }),
    );
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      'TR',
      expect.objectContaining({ action: 'kyc.business_rejected' }),
    );
  });

  it('görevli kendi başvurusuna karar veremez', async () => {
    const { service, tx } = setup();
    const self = { userId: USER, market: 'TR' } as AuthUser;
    const error = await rejection(service.approve('TR', USER, self, META));
    expect([error.key, error.getStatus()]).toEqual(['kyc.errors.businessSelfReview', 409]);
    expect(tx.businessProfile.updateMany).not.toHaveBeenCalled();
  });

  it('bekleyen değilse 409, kayıt yoksa 404; bildirim gitmez', async () => {
    const decided = setup({ updated: 0 });
    const conflict = await rejection(decided.service.approve('TR', USER, staff, META));
    expect([conflict.key, conflict.getStatus()]).toEqual(['kyc.errors.businessNotPending', 409]);
    expect(decided.notifications.notifySafely).not.toHaveBeenCalled();
    const missing = setup({ business: null, updated: 0 });
    expect((await rejection(missing.service.approve('TR', USER, staff, META))).getStatus()).toBe(
      404,
    );
    expect((await rejection(missing.service.approve('TR', 'x', staff, META))).getStatus()).toBe(
      404,
    );
  });
});
