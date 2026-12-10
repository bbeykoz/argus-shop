import { getMarketConfig } from '@argus/config';
import { encodeId } from '@argus/types';
import { describe, expect, it, vi } from 'vitest';
import { rejection } from '../../test/kyc-helpers.js';
import { memoryRouter } from '../../test/memory-db.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import { OrderTransitions } from '../orders/order-transitions.service.js';
import { testEnv } from '../test-env.js';
import { PenaltiesService } from './penalties.service.js';
import { StandingService } from './standing.service.js';

const id = (n: number) => `0193a5b2-7c1e-7f00-8a00-${String(n).padStart(12, '0')}`;
const USER = id(1);
const BUYER = id(2);
const MODERATOR = id(3);
const REVIEWER = id(4);
const LISTING = id(10);
const NOW = new Date('2026-12-10T12:00:00Z');
const DAY = 86_400_000;
const META = { ip: '127.0.0.1', userAgent: 'vitest' };
const moderator = { userId: MODERATOR, market: 'TR' } as AuthUser;
const reviewer = { userId: REVIEWER, market: 'TR' } as AuthUser;
const user = { userId: USER, market: 'TR' } as AuthUser;
const STATEMENT = 'İlan açıklamasında IBAN paylaşıldı ve alıcı platform dışına yönlendirildi.';

async function setup() {
  const { dbs, router } = memoryRouter();
  const databases = router as unknown as DatabaseRouter;
  const notifications = { notifySafely: vi.fn(async () => undefined) };
  const audit = new AuditService(new PiiCrypto(testEnv()));
  const standing = new StandingService(
    databases,
    audit,
    notifications as unknown as NotificationsService,
  );
  const notifier = { transition: vi.fn(async () => undefined), riskHeld: vi.fn() };
  const transitions = new OrderTransitions(
    databases,
    { enqueue: vi.fn(async () => undefined) } as never,
    notifier as never,
  );
  const service = new PenaltiesService(
    databases,
    standing,
    audit,
    notifications as unknown as NotificationsService,
    transitions,
  );
  const db = dbs.TR;
  for (const userId of [USER, BUYER]) {
    await db.user.create({ data: { id: userId, emailHash: userId, createdAt: NOW } as never });
  }
  await db.profile.create({ data: { userId: USER, displayName: 'Satıcı' } as never });
  await db.listing.create({
    data: { id: LISTING, sellerId: USER, status: 'RESERVED', title: 'Bot' } as never,
  });
  return { db, service, standing, notifications, notifier };
}

const userRow = (db: Awaited<ReturnType<typeof setup>>['db']) =>
  db.user.rows.find((u) => u.id === USER)!;

async function order(db: Awaited<ReturnType<typeof setup>>['db'], status: string, n: number) {
  return db.order.create({
    data: {
      id: id(100 + n),
      listingId: LISTING,
      listingTitle: 'Bot',
      sellerId: USER,
      buyerId: BUYER,
      fulfillment: 'SHIPPING',
      currency: 'TRY',
      itemMinor: 10_000n,
      shippingMinor: 0n,
      buyerTotalMinor: 10_000n,
      sellerCommissionMinor: 500n,
      sellerNetMinor: 9_500n,
      paymentDeadline: new Date(NOW.getTime() + DAY),
      status,
    } as never,
  });
}

describe('PenaltiesService.apply', () => {
  it('kısıtlama: durum ve bitiş yaptırımdan; gerekçe bildirimi; öneri bir üst basamak', async () => {
    const s = await setup();
    const view = await s.service.apply(
      'TR',
      USER,
      { level: 'RESTRICTION', reason: 'OFF_PLATFORM', statement: STATEMENT, days: 3 },
      moderator,
      META,
      NOW,
    );
    expect(view).toMatchObject({ level: 'RESTRICTION', active: true, issuedById: MODERATOR });
    expect(userRow(s.db)).toMatchObject({
      status: 'RESTRICTED',
      restrictedUntil: new Date(NOW.getTime() + 3 * DAY),
    });
    expect(s.notifications.notifySafely).toHaveBeenCalledWith(
      { market: 'TR', userId: USER },
      expect.objectContaining({
        type: 'penaltyApplied',
        data: expect.objectContaining({ level: 'RESTRICTION', days: 3, source: 'MODERATOR' }),
      }),
    );
    expect(s.db.auditLog.rows.map((r) => r.action)).toEqual(
      expect.arrayContaining(['penalty.applied', 'account.standing_changed']),
    );
    const history = await s.service.history('TR', USER, 'SPAM', NOW);
    expect(history.user).toMatchObject({ displayName: 'Satıcı', status: 'RESTRICTED' });
    expect(history.suggested).toBe('SUSPENSION');
    expect(history.items).toHaveLength(1);
    expect(s.notifier.transition).not.toHaveBeenCalled();
  });

  it('askıya alma ödenmemiş siparişleri iptal eder, ödenmişler sürer', async () => {
    const s = await setup();
    await order(s.db, 'PENDING_PAYMENT', 1);
    await order(s.db, 'PAID', 2);
    await s.service.apply(
      'TR',
      USER,
      { level: 'SUSPENSION', reason: 'FRAUD', statement: STATEMENT },
      moderator,
      META,
      NOW,
    );
    expect(userRow(s.db)).toMatchObject({
      status: 'SUSPENDED',
      restrictedUntil: new Date(
        NOW.getTime() + getMarketConfig('TR').penalties.defaultDays.SUSPENSION * DAY,
      ),
    });
    const statuses = s.db.order.rows.map((o) => o.status);
    expect(statuses).toEqual(['CANCELLED', 'PAID']);
    expect(s.notifier.transition).toHaveBeenCalledWith(
      'TR',
      expect.objectContaining({ id: id(101) }),
      'penaltyCancelled',
      'SYSTEM',
    );
  });

  it('kalıcı kapatma süresiz; kendine, silinen hesaba, başkasının ilanına ve uzun süreye ret', async () => {
    const s = await setup();
    await s.service.apply(
      'TR',
      USER,
      { level: 'BAN', reason: 'FAKE_ACCOUNT', statement: STATEMENT, days: 30 },
      moderator,
      META,
      NOW,
    );
    expect(userRow(s.db)).toMatchObject({ status: 'BANNED', restrictedUntil: null });
    expect(s.db.penalty.rows[0]!.endsAt).toBeNull();

    const input = { level: 'WARNING' as const, reason: 'SPAM' as const, statement: STATEMENT };
    const self = { userId: USER, market: 'TR' } as AuthUser;
    expect((await rejection(s.service.apply('TR', USER, input, self, META))).key).toBe(
      'penalties.errors.self',
    );
    expect(
      (await rejection(s.service.apply('TR', 'bozuk', input, moderator, META))).getStatus(),
    ).toBe(404);
    expect((await rejection(s.service.apply('TR', id(77), input, moderator, META))).key).toBe(
      'penalties.errors.notFound',
    );
    expect(
      (
        await rejection(
          s.service.apply('TR', BUYER, { ...input, listingId: LISTING }, moderator, META),
        )
      ).key,
    ).toBe('penalties.errors.listingMismatch');
    expect(
      (await rejection(s.service.apply('TR', BUYER, { ...input, days: 9999 }, moderator, META)))
        .details.fields,
    ).toEqual([{ field: 'days', code: 'too_big' }]);
    await s.db.user.update({ where: { id: BUYER }, data: { status: 'PENDING_DELETION' } });
    expect((await rejection(s.service.apply('TR', BUYER, input, moderator, META))).key).toBe(
      'penalties.errors.userUnavailable',
    );
  });

  it('süresi dolan yaptırım taramayla kalkar; altındaki kısıtlama sürer', async () => {
    const s = await setup();
    const base = { reason: 'SPAM' as const, statement: STATEMENT };
    await s.service.apply(
      'TR',
      USER,
      { ...base, level: 'RESTRICTION', days: 10 },
      moderator,
      META,
      NOW,
    );
    await s.service.apply(
      'TR',
      USER,
      { ...base, level: 'SUSPENSION', days: 2 },
      moderator,
      META,
      NOW,
    );
    expect(userRow(s.db).status).toBe('SUSPENDED');
    const later = new Date(NOW.getTime() + 3 * DAY);
    expect(await s.standing.sweep('TR', later)).toBe(1);
    expect(userRow(s.db)).toMatchObject({
      status: 'RESTRICTED',
      restrictedUntil: new Date(NOW.getTime() + 10 * DAY),
    });
    expect(await s.standing.sweep('TR', new Date(NOW.getTime() + 11 * DAY))).toBe(1);
    expect(userRow(s.db).status).toBe('ACTIVE');
  });
});

describe('itiraz ve kaldırma', () => {
  async function penalized() {
    const s = await setup();
    await s.service.apply(
      'TR',
      USER,
      { level: 'SUSPENSION', reason: 'SPAM', statement: STATEMENT, days: 5 },
      moderator,
      META,
      NOW,
    );
    const mine = await s.service.mine(user, NOW);
    return { ...s, penaltyId: mine.items[0]!.id };
  }

  it('kullanıcı gerekçeyi görür ve bir kez itiraz eder', async () => {
    const s = await penalized();
    const mine = await s.service.mine(user, NOW);
    expect(mine).toMatchObject({ status: 'SUSPENDED' });
    expect(mine.items[0]).toMatchObject({
      level: 'SUSPENSION',
      statement: STATEMENT,
      automated: false,
      active: true,
      canAppeal: true,
      appeal: null,
    });
    const text = 'Paylaşılan numara kargo takip numarasıydı, IBAN değil.';
    await s.service.appeal(user, s.penaltyId, text, META);
    expect((await rejection(s.service.appeal(user, s.penaltyId, text, META))).key).toBe(
      'penalties.errors.alreadyAppealed',
    );
    const after = await s.service.mine(user, NOW);
    expect(after.items[0]).toMatchObject({ canAppeal: false, appeal: { status: 'PENDING' } });

    const other = { userId: BUYER, market: 'TR' } as AuthUser;
    expect((await rejection(s.service.appeal(other, s.penaltyId, text, META))).key).toBe(
      'penalties.errors.notFound',
    );
    expect((await rejection(s.service.appeal(user, 'bozuk', text, META))).key).toBe(
      'penalties.errors.notFound',
    );
  });

  it('itiraz süresi dolunca kabul edilmez', async () => {
    const s = await penalized();
    await s.db.penalty.updateMany({
      data: { createdAt: new Date(Date.now() - 200 * DAY) },
    });
    expect((await rejection(s.service.appeal(user, s.penaltyId, 'x'.repeat(30), META))).key).toBe(
      'penalties.errors.appealExpired',
    );
  });

  it('yaptırımı veren karar veremez; başka görevli kaldırır ve durum düzelir', async () => {
    const s = await penalized();
    await s.service.appeal(user, s.penaltyId, 'x'.repeat(30), META);
    const queue = await s.service.appealQueue('TR');
    expect(queue.items).toHaveLength(1);
    const appealId = queue.items[0]!.id;
    expect((await s.service.appealDetail('TR', appealId, moderator)).canDecide).toBe(false);
    expect((await s.service.appealDetail('TR', appealId, reviewer)).canDecide).toBe(true);
    const decision = { outcome: 'REVOKED' as const, note: 'Numara kargo takip numarası çıktı.' };
    expect(
      (await rejection(s.service.decideAppeal('TR', appealId, decision, moderator, META))).key,
    ).toBe('penalties.errors.sameReviewer');
    await s.service.decideAppeal('TR', appealId, decision, reviewer, META);
    expect(userRow(s.db)).toMatchObject({ status: 'ACTIVE', restrictedUntil: null });
    expect(s.db.penalty.rows[0]).toMatchObject({ revokedById: REVIEWER });
    expect(s.notifications.notifySafely).toHaveBeenLastCalledWith(
      { market: 'TR', userId: USER },
      expect.objectContaining({
        type: 'appealDecided',
        data: expect.objectContaining({ outcome: 'REVOKED' }),
      }),
    );
    expect(
      (await rejection(s.service.decideAppeal('TR', appealId, decision, reviewer, META))).key,
    ).toBe('penalties.errors.appealClosed');
    expect((await s.service.appealQueue('TR')).items).toHaveLength(0);
  });

  it('itiraz yerinde bulunursa yaptırım sürer', async () => {
    const s = await penalized();
    await s.service.appeal(user, s.penaltyId, 'x'.repeat(30), META);
    const appealId = (await s.service.appealQueue('TR')).items[0]!.id;
    await s.service.decideAppeal(
      'TR',
      appealId,
      { outcome: 'UPHELD', note: 'Mesaj içeriği IBAN paylaşımını açıkça gösteriyor.' },
      reviewer,
      META,
    );
    expect(userRow(s.db).status).toBe('SUSPENDED');
  });

  it('görevli doğrudan kaldırır; bekleyen itiraz kapanır; ikinci kez kaldırılamaz', async () => {
    const s = await penalized();
    await s.service.appeal(user, s.penaltyId, 'x'.repeat(30), META);
    const penaltyId = s.db.penalty.rows[0]!.id as string;
    await s.service.revoke('TR', penaltyId, 'Yanlış hesap seçildi.', reviewer, META);
    expect(userRow(s.db).status).toBe('ACTIVE');
    expect(s.db.penaltyAppeal.rows[0]).toMatchObject({ status: 'REVOKED' });
    expect((await rejection(s.service.revoke('TR', penaltyId, 'tekrar', reviewer, META))).key).toBe(
      'penalties.errors.revoked',
    );
    expect((await rejection(s.service.revoke('TR', id(99), 'yok', reviewer, META))).key).toBe(
      'penalties.errors.notFound',
    );
    expect(
      (await rejection(s.service.appeal(user, encodeId('TR', penaltyId), 'x'.repeat(30), META)))
        .key,
    ).toBe('penalties.errors.alreadyAppealed');
  });
});
