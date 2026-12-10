import { encodeId } from '@argus/types';
import { describe, expect, it, vi } from 'vitest';
import { rejection } from '../../test/kyc-helpers.js';
import { memoryRouter } from '../../test/memory-db.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import { account, ledger } from '../ledger/ledger.js';
import type { OrderNotifier } from '../orders/order-notifier.service.js';
import { OrderTransitions } from '../orders/order-transitions.service.js';
import { testEnv } from '../test-env.js';
import { RiskReviewService } from './risk-review.service.js';

const id = (n: number) => `0193a5b2-7c1e-7f00-8a00-${String(n).padStart(12, '0')}`;
const SELLER = id(1);
const BUYER = id(2);
const STAFF = id(3);
const LISTING = id(10);
const NOW = new Date('2026-12-10T12:00:00Z');
const HOUR = 3_600_000;
const META = { ip: '127.0.0.1', userAgent: 'vitest' };
const staff: AuthUser = { userId: STAFF, market: 'TR' } as AuthUser;

async function setup(order: Record<string, unknown> = {}) {
  const { dbs, router } = memoryRouter();
  const databases = router as unknown as DatabaseRouter;
  const notifier = {
    transition: vi.fn(async () => undefined),
    riskHeld: vi.fn(async () => undefined),
    riskCleared: vi.fn(async () => undefined),
  };
  const queue = { enqueue: vi.fn(async () => undefined) };
  const transitions = new OrderTransitions(databases, queue as never, notifier as never);
  const reviews = new RiskReviewService(
    databases,
    transitions,
    notifier as unknown as OrderNotifier,
    new AuditService(new PiiCrypto(testEnv())),
  );
  const db = dbs.TR;
  for (const userId of [SELLER, BUYER]) {
    await db.user.create({
      data: { id: userId, emailHash: userId, createdAt: NOW, kycLevel: 1 } as never,
    });
  }
  await db.listing.create({
    data: { id: LISTING, sellerId: SELLER, status: 'RESERVED', title: 'Bot' } as never,
  });
  const created = await db.order.create({
    data: {
      listingId: LISTING,
      listingTitle: 'Bot',
      sellerId: SELLER,
      buyerId: BUYER,
      fulfillment: 'SHIPPING',
      currency: 'TRY',
      itemMinor: 250_000n,
      shippingMinor: 9_990n,
      buyerTotalMinor: 259_990n,
      sellerCommissionMinor: 12_500n,
      sellerNetMinor: 237_500n,
      paymentDeadline: NOW,
      riskScore: 70,
      riskHoldAt: new Date(NOW.getTime() - 80 * HOUR),
      ...order,
    } as never,
  });
  await db.riskAssessment.create({
    data: {
      subject: 'ORDER',
      orderId: created.id,
      userId: BUYER,
      score: 70,
      review: true,
      signals: [
        { code: 'SAME_PARTY', weight: 40 },
        { code: 'RETIRED_SIGNAL', weight: 5 },
        { code: 'DUPLICATE_PHOTO', weight: 30 },
      ],
    },
  });
  const publicId = encodeId('TR', created.id as string);
  const apply = (
    event: Parameters<OrderTransitions['apply']>[2],
    actor: 'PROVIDER' | 'SELLER' | 'SYSTEM' | 'BUYER',
  ) =>
    transitions.apply('TR', created.id as string, event, {
      actor,
      actorId: actor === 'BUYER' ? BUYER : actor === 'SELLER' ? SELLER : undefined,
      now: NOW,
    });
  return { db, reviews, notifier, queue, publicId, orderId: created.id as string, apply };
}

describe('RiskReviewService', () => {
  it('kuyruk ve ayrıntı: sinyaller (bilinmeyen kod atlanır), süre aşımı, kişisel veri yok', async () => {
    const t = await setup();
    await t.apply('paid', 'PROVIDER');
    const queue = await t.reviews.queue('TR', 'open', NOW);
    expect(queue.items).toHaveLength(1);
    expect(queue.items[0]).toMatchObject({
      id: t.publicId,
      score: 70,
      overdue: true,
      payoutWaiting: false,
      disputeOpen: false,
      actions: ['approve', 'reject'],
    });
    expect((await t.reviews.queue('TR', 'reviewed', NOW)).items).toEqual([]);
    const detail = await t.reviews.detail('TR', t.publicId, staff, META, NOW);
    expect(detail.signals.map((s) => s.code)).toEqual(['SAME_PARTY', 'DUPLICATE_PHOTO']);
    expect(detail.buyer).toMatchObject({ accountAgeDays: 0, kycLevel: 1, completedOrders: 0 });
    expect(t.db.auditLog.rows.map((r) => r.action)).toEqual(['risk.order_viewed']);
    // Başka marketin kimliği ve incelemeye düşmemiş sipariş yok sayılır.
    expect((await rejection(t.reviews.detail('BG', t.publicId, staff, META))).key).toBe(
      'risk.errors.notFound',
    );
  });

  it('tamamlanmış siparişte onay kazancı bırakır ve satıcıya bildirir; ikinci karar 409', async () => {
    const t = await setup();
    await t.apply('paid', 'PROVIDER');
    await t.apply('shipped', 'SELLER');
    await t.apply('delivered', 'SYSTEM');
    await t.apply('approved', 'BUYER');
    expect(t.notifier.riskHeld).toHaveBeenCalledTimes(1);
    expect(await ledger.balance(t.db as never, account.sellerAvailable(SELLER))).toBe(0n);
    expect((await t.reviews.queue('TR', 'open', NOW)).items[0]?.payoutWaiting).toBe(true);

    const approved = await t.reviews.approve(
      'TR',
      t.publicId,
      staff,
      { note: ' tamam ' },
      META,
      NOW,
    );
    expect(approved).toMatchObject({ actions: [], review: { outcome: 'APPROVED', note: 'tamam' } });
    expect(await ledger.balance(t.db as never, account.sellerAvailable(SELLER))).toBe(237_500n);
    expect(t.notifier.riskCleared).toHaveBeenCalledTimes(1);
    expect((await rejection(t.reviews.approve('TR', t.publicId, staff, {}, META))).key).toBe(
      'risk.errors.alreadyReviewed',
    );
    expect(
      (await rejection(t.reviews.reject('TR', t.publicId, staff, { note: 'x'.repeat(20) }, META)))
        .key,
    ).toBe('risk.errors.alreadyReviewed');
    expect((await t.reviews.queue('TR', 'reviewed', NOW)).items).toHaveLength(1);
  });

  it('tamamlanmadan onay: bildirim yok, kazanç tamamlanınca normal akışla', async () => {
    const t = await setup();
    await t.apply('paid', 'PROVIDER');
    await t.reviews.approve('TR', t.publicId, staff, {}, META, NOW);
    expect(t.notifier.riskCleared).not.toHaveBeenCalled();
    const order = await t.db.order.findUniqueOrThrow({ where: { id: t.orderId } });
    expect(order).toMatchObject({ riskOutcome: 'APPROVED', riskNote: null });
    await t.apply('shipped', 'SELLER');
    await t.apply('delivered', 'SYSTEM');
    await t.apply('approved', 'BUYER');
    expect(t.notifier.riskHeld).not.toHaveBeenCalled();
    expect(await ledger.balance(t.db as never, account.sellerAvailable(SELLER))).toBe(237_500n);
  });

  it('ret: iade, ilan FRAUD koduyla kaldırılır; uyuşmazlık açıkken ret yok', async () => {
    const t = await setup();
    await t.apply('paid', 'PROVIDER');
    const rejected = await t.reviews.reject(
      'TR',
      t.publicId,
      staff,
      { note: 'Aynı cihazdan kendi kendine satış şüphesi.' },
      META,
      NOW,
    );
    expect(rejected).toMatchObject({ status: 'REFUNDED', review: { outcome: 'REJECTED' } });
    expect(await ledger.balance(t.db as never, account.refunds)).toBe(259_990n);
    // Kuruluşa iade komutu ödeme kaydı gerektirir: entegrasyon testinde (risk.int-spec).
    expect(await t.db.listing.findUniqueOrThrow({ where: { id: LISTING } })).toMatchObject({
      status: 'REJECTED',
      rejectCode: 'FRAUD',
    });
    expect(t.db.auditLog.rows.map((r) => r.action)).toEqual(['risk.order_rejected']);

    const disputed = await setup({ status: 'DISPUTED' });
    expect(
      (
        await rejection(
          disputed.reviews.reject('TR', disputed.publicId, staff, { note: 'x'.repeat(20) }, META),
        )
      ).key,
    ).toBe('risk.errors.disputeOpen');
    expect((await disputed.reviews.queue('TR', 'open', NOW)).items[0]?.actions).toEqual([
      'approve',
    ]);
  });
});
