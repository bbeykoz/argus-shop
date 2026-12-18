import { describe, expect, it, vi } from 'vitest';
import { rejection } from '../../test/kyc-helpers.js';
import { memoryRouter } from '../../test/memory-db.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { TokenService } from '../auth/token.service.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import type { ListingsService } from '../listings/listings.service.js';
import type { MailService } from '../mail/mail.service.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import type { OrderTransitions } from '../orders/order-transitions.service.js';
import { PenaltiesService } from '../penalties/penalties.service.js';
import { StandingService } from '../penalties/standing.service.js';
import { testEnv } from '../test-env.js';
import { dsaResolveSchema } from './dsa.controller.js';
import { DsaService, shortRef } from './dsa.service.js';

const id = (n: number) => `0193a5b2-7c1e-7f00-8a00-${String(n).padStart(12, '0')}`;
const SELLER = id(1);
const LISTING = id(10);
const MODERATOR = id(3);
const META = { ip: '203.0.113.9', userAgent: 'vitest' };
const ctx = { market: 'TR' as const, locale: 'tr' as const };
const moderator = { userId: MODERATOR, market: 'TR' } as AuthUser;
const NOTICE = {
  listingId: LISTING,
  reason: 'ILLEGAL_PRODUCT' as const,
  explanation: 'İlanda reçeteli ilaç satılıyor; açıklamada etken madde ve doz yazıyor.',
  name: 'Ayşe Yılmaz',
  email: 'Ayse@Example.com',
};

async function setup(listingStatus = 'ACTIVE') {
  const { dbs, router } = memoryRouter();
  const databases = router as unknown as DatabaseRouter;
  const env = testEnv();
  const pii = new PiiCrypto(env);
  const mail = { sendInBackground: vi.fn() };
  const listings = { reject: vi.fn(async () => undefined) };
  const tokens = new TokenService(env);
  const audit = new AuditService(pii);
  const notifications = { notifySafely: vi.fn(async () => undefined) };
  const standing = new StandingService(
    databases,
    audit,
    notifications as unknown as NotificationsService,
  );
  const transitions = { apply: vi.fn(async () => undefined) };
  const penalties = new PenaltiesService(
    databases,
    standing,
    audit,
    notifications as unknown as NotificationsService,
    transitions as unknown as OrderTransitions,
  );
  const service = new DsaService(
    env,
    databases,
    pii,
    tokens,
    mail as unknown as MailService,
    audit,
    listings as unknown as ListingsService,
    penalties,
  );
  await dbs.TR.user.create({
    data: { id: SELLER, emailHash: SELLER, status: 'ACTIVE' } as never,
  });
  await dbs.TR.listing.create({
    data: { id: LISTING, sellerId: SELLER, status: listingStatus, title: 'İlaç' } as never,
  });
  return { db: dbs.TR, service, mail, listings, notifications };
}

/** Onay e-postasındaki bağlantının parçasından token. */
function tokenOf(mail: { sendInBackground: ReturnType<typeof vi.fn> }, call = 0): string {
  const { text } = mail.sendInBackground.mock.calls[call]![0] as { text: string };
  const match = /#token=([\w.-]+)/.exec(text);
  return decodeURIComponent(match![1]!);
}

describe('DsaService bildirim ve onay', () => {
  it('onaysız bildirim kuyrukta görünmez; e-posta onayıyla girer, alındı gider', async () => {
    const s = await setup();
    await s.service.submit(ctx, NOTICE, META);
    expect(s.db.dsaNotice.rows[0]).toMatchObject({
      status: 'UNVERIFIED',
      reporterName: 'Ayşe Yılmaz',
      goodFaith: true,
      locale: 'tr',
    });
    // Adres düz metin saklanmaz.
    expect(JSON.stringify(s.db.dsaNotice.rows[0])).not.toContain('example.com');
    const confirm = s.mail.sendInBackground.mock.calls[0]![0] as { to: string; subject: string };
    expect(confirm.to).toBe('ayse@example.com');
    expect((await s.service.queue('TR')).items).toHaveLength(0);

    await s.service.confirm(tokenOf(s.mail), META);
    const queue = await s.service.queue('TR');
    expect(queue.items).toEqual([
      expect.objectContaining({
        reason: 'ILLEGAL_PRODUCT',
        listing: { id: LISTING, title: 'İlaç', status: 'ACTIVE' },
      }),
    ]);
    const receipt = s.mail.sendInBackground.mock.calls[1]![0] as { text: string };
    expect(receipt.text).toContain(queue.items[0]!.reference);
    expect(s.db.auditLog.rows.map((r) => r.action)).toEqual([
      'dsa.notice_submitted',
      'dsa.notice_confirmed',
    ]);

    // Token tek kullanımlık.
    expect((await rejection(s.service.confirm(tokenOf(s.mail), META))).key).toBe(
      'dsa.errors.invalidLink',
    );
    expect((await rejection(s.service.confirm('bozuk', META))).key).toBe('dsa.errors.invalidLink');
  });

  it('süresi dolan bağlantı geçersiz', async () => {
    const s = await setup();
    await s.service.submit(ctx, NOTICE, META);
    await s.db.dsaNotice.updateMany({ data: { tokenExpiresAt: new Date(Date.now() - 1000) } });
    expect((await rejection(s.service.confirm(tokenOf(s.mail), META))).key).toBe(
      'dsa.errors.invalidLink',
    );
  });

  it('yayında olmayan ilan 404; e-posta başına günlük sınır', async () => {
    const hidden = await setup('DRAFT');
    expect((await rejection(hidden.service.submit(ctx, NOTICE, META))).key).toBe(
      'dsa.errors.notFound',
    );
    expect(
      (await rejection(hidden.service.submit(ctx, { ...NOTICE, listingId: 'x' }, META))).key,
    ).toBe('dsa.errors.notFound');
    const s = await setup();
    for (let n = 0; n < 5; n += 1) await s.service.submit(ctx, NOTICE, META);
    const limited = await rejection(
      s.service.submit(ctx, { ...NOTICE, email: 'AYSE@example.com' }, META),
    );
    expect(limited.key).toBe('dsa.errors.tooMany');
    expect(limited.getStatus()).toBe(429);
    // Ad verilmeyen bildirimde (çocuk güvenliği) genel hitap.
    await s.service.submit(
      ctx,
      { ...NOTICE, reason: 'CHILD_SAFETY', name: undefined, email: 'baska@example.com' },
      META,
    );
    const last = s.mail.sendInBackground.mock.calls.at(-1)![0] as { text: string };
    expect(last.text).toContain('Bildirim sahibi');
  });
});

describe('DsaService karar', () => {
  async function confirmed(listingStatus = 'ACTIVE') {
    const s = await setup(listingStatus);
    await s.service.submit(ctx, NOTICE, META);
    await s.service.confirm(tokenOf(s.mail), META);
    const noticeId = s.db.dsaNotice.rows[0]!.id as string;
    return { ...s, noticeId };
  }

  it('içerik kaldırma ilanı reddeder; bildirene karar ve gerekçe gider', async () => {
    const s = await confirmed();
    const detail = await s.service.detail('TR', s.noticeId);
    expect(detail).toMatchObject({
      reporterName: 'Ayşe Yılmaz',
      status: 'OPEN',
      listing: { id: LISTING, sellerId: SELLER },
      relatedNotices: 0,
    });
    expect(detail).not.toHaveProperty('reporterEmailEnc');
    const note = 'Reçeteli ilaç satışı yasak ürünler listesinde; ilan kaldırıldı.';
    await s.service.resolve(
      'TR',
      s.noticeId,
      { decision: 'CONTENT_REMOVED', note, rejectCode: 'PROHIBITED_ITEM' },
      moderator,
      META,
    );
    expect(s.listings.reject).toHaveBeenCalledWith(
      'TR',
      LISTING,
      { code: 'PROHIBITED_ITEM', note },
      moderator,
      META,
    );
    expect(s.db.dsaNotice.rows[0]).toMatchObject({
      status: 'RESOLVED',
      decision: 'CONTENT_REMOVED',
      decidedById: MODERATOR,
    });
    const decided = s.mail.sendInBackground.mock.calls.at(-1)![0] as { text: string };
    expect(decided.text).toContain(note);
    expect(decided.text).toContain(shortRef({ id: s.noticeId }));
    expect(
      (
        await rejection(
          s.service.resolve('TR', s.noticeId, { decision: 'NO_ACTION', note }, moderator, META),
        )
      ).key,
    ).toBe('dsa.errors.closed');
  });

  it('işlem yapılmadı kararında ilana dokunulmaz; kod olmadan kaldırma reddedilir', async () => {
    const s = await confirmed();
    const note = 'Ürün yasal satış kapsamında; ilan kurallara uygun.';
    expect(
      (
        await rejection(
          s.service.resolve(
            'TR',
            s.noticeId,
            { decision: 'CONTENT_REMOVED', note },
            moderator,
            META,
          ),
        )
      ).getStatus(),
    ).toBe(400);
    await s.service.resolve('TR', s.noticeId, { decision: 'NO_ACTION', note }, moderator, META);
    expect(s.listings.reject).not.toHaveBeenCalled();
    expect(s.db.dsaNotice.rows[0]).toMatchObject({ decision: 'NO_ACTION' });
  });

  it('satılmış ilan kaldırılamaz; zaten reddedilmişse karar kaydedilir', async () => {
    const sold = await confirmed();
    await sold.db.listing.update({ where: { id: LISTING }, data: { status: 'SOLD' } });
    const input = {
      decision: 'CONTENT_REMOVED' as const,
      note: 'Yasak ürün; ilan kaldırılmalı.',
      rejectCode: 'PROHIBITED_ITEM' as const,
    };
    expect(
      (await rejection(sold.service.resolve('TR', sold.noticeId, input, moderator, META))).key,
    ).toBe('dsa.errors.cannotRemove');
    await sold.db.listing.update({ where: { id: LISTING }, data: { status: 'REJECTED' } });
    await sold.service.resolve('TR', sold.noticeId, input, moderator, META);
    expect(sold.listings.reject).not.toHaveBeenCalled();
  });

  it('kaldırma kararıyla satıcıya yaptırım verilir ve bildirime bağlanır (ADR-0065)', async () => {
    const s = await confirmed();
    const note = 'Reçeteli ilaç satışı yasak ürünler listesinde; ilan kaldırıldı.';
    const statement = 'İlanda reçeteli ilaç satıldı; yasak ürün kuralı ihlal edildi.';
    await s.service.resolve(
      'TR',
      s.noticeId,
      {
        decision: 'CONTENT_REMOVED',
        note,
        rejectCode: 'PROHIBITED_ITEM',
        penalty: { level: 'RESTRICTION', reason: 'PROHIBITED_ITEM', statement, days: 7 },
      },
      moderator,
      META,
    );
    expect(s.db.penalty.rows).toHaveLength(1);
    const penalty = s.db.penalty.rows[0]!;
    expect(penalty).toMatchObject({
      userId: SELLER,
      level: 'RESTRICTION',
      source: 'MODERATOR',
      listingId: LISTING,
      dsaNoticeId: s.noticeId,
      issuedById: MODERATOR,
    });
    expect(s.db.user.rows.find((u) => u.id === SELLER)).toMatchObject({ status: 'RESTRICTED' });
    expect(s.notifications.notifySafely).toHaveBeenCalledWith(
      { market: 'TR', userId: SELLER },
      expect.objectContaining({ type: 'penaltyApplied' }),
    );
    const resolved = s.db.auditLog.rows.find((r) => r.action === 'dsa.notice_resolved');
    expect(resolved?.metadata).toMatchObject({ penaltyId: penalty.id });
    const detail = await s.service.detail('TR', s.noticeId);
    expect(detail.penalty).toMatchObject({ id: penalty.id, level: 'RESTRICTION', revokedAt: null });
  });

  it('yaptırım verilemiyorsa ilan reddedilmez ve bildirim açık kalır', async () => {
    const s = await confirmed();
    const input = {
      decision: 'CONTENT_REMOVED' as const,
      note: 'Reçeteli ilaç satışı yasak ürünler listesinde; ilan kaldırıldı.',
      rejectCode: 'PROHIBITED_ITEM' as const,
      penalty: {
        level: 'WARNING' as const,
        reason: 'PROHIBITED_ITEM' as const,
        statement: 'İlanda reçeteli ilaç satıldı; yasak ürün kuralı ihlal edildi.',
      },
    };
    const self = { userId: SELLER, market: 'TR' } as AuthUser;
    expect((await rejection(s.service.resolve('TR', s.noticeId, input, self, META))).key).toBe(
      'penalties.errors.self',
    );
    await s.db.user.update({ where: { id: SELLER }, data: { status: 'DELETED' } });
    expect((await rejection(s.service.resolve('TR', s.noticeId, input, moderator, META))).key).toBe(
      'penalties.errors.userUnavailable',
    );
    expect(s.listings.reject).not.toHaveBeenCalled();
    expect(s.db.dsaNotice.rows[0]).toMatchObject({ status: 'OPEN' });
    expect(s.db.penalty.rows).toHaveLength(0);
  });

  it('işlem yapılmadı kararına yaptırım eklenemez', async () => {
    const s = await confirmed();
    const error = await rejection(
      s.service.resolve(
        'TR',
        s.noticeId,
        {
          decision: 'NO_ACTION',
          note: 'Ürün yasal satış kapsamında; ilan kurallara uygun.',
          penalty: {
            level: 'WARNING',
            reason: 'OTHER',
            statement: 'Bu yaptırım verilmemeli; karar işlem yapılmadı.',
          },
        },
        moderator,
        META,
      ),
    );
    expect(error.getStatus()).toBe(400);
    expect(s.db.dsaNotice.rows[0]).toMatchObject({ status: 'OPEN' });
  });

  it('onaysız veya olmayan bildirim 404', async () => {
    const s = await setup();
    await s.service.submit(ctx, NOTICE, META);
    const unverified = s.db.dsaNotice.rows[0]!.id as string;
    expect((await rejection(s.service.detail('TR', unverified))).key).toBe('dsa.errors.notFound');
    expect((await rejection(s.service.detail('TR', 'bozuk'))).key).toBe('dsa.errors.notFound');
    expect(
      (
        await rejection(
          s.service.resolve(
            'TR',
            unverified,
            { decision: 'NO_ACTION', note: 'x' },
            moderator,
            META,
          ),
        )
      ).key,
    ).toBe('dsa.errors.notFound');
  });
});

describe('dsaResolveSchema', () => {
  const note = 'Reçeteli ilaç satışı yasak ürünler listesinde; ilan kaldırıldı.';
  const penalty = {
    level: 'WARNING',
    reason: 'PROHIBITED_ITEM',
    statement: 'İlanda reçeteli ilaç satıldı; yasak ürün kuralı ihlal edildi.',
  };

  it('yaptırım yalnızca içerik kaldırma kararıyla, ilan kimliği olmadan', () => {
    const removed = { decision: 'CONTENT_REMOVED', note, rejectCode: 'PROHIBITED_ITEM' };
    expect(dsaResolveSchema.safeParse({ ...removed, penalty }).success).toBe(true);
    expect(dsaResolveSchema.safeParse({ decision: 'NO_ACTION', note, penalty }).success).toBe(
      false,
    );
    expect(
      dsaResolveSchema.safeParse({ ...removed, penalty: { ...penalty, listingId: LISTING } })
        .success,
    ).toBe(false);
    expect(
      dsaResolveSchema.safeParse({ ...removed, penalty: { ...penalty, statement: 'kısa' } })
        .success,
    ).toBe(false);
  });
});
