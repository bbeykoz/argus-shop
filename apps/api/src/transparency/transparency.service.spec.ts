import { createTranslator } from '@argus/i18n';
import { unzipSync, strFromU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { memoryRouter } from '../../test/memory-db.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import { testEnv } from '../test-env.js';
import { transparencyExportSchema } from './transparency.controller.js';
import { median, rejectCodeOf, transparencyRange } from './transparency-report.js';
import { transparencySheets } from './transparency-sheets.js';
import { TransparencyService } from './transparency.service.js';

const id = (n: number) => `0193a5b2-7c1e-7f00-8a00-${String(n).padStart(12, '0')}`;
const USER = id(1);
const LISTING = id(10);
const META = { ip: '203.0.113.9', userAgent: 'vitest' };
const moderator = { userId: id(3), market: 'BG' } as AuthUser;
const TZ = 'Europe/Istanbul';
/** İstanbul'da 1 Ocak 2027 01:00: dönemin içinde. */
const FIRST = new Date('2026-12-31T22:00:00Z');
/** İstanbul'da 31 Aralık 2026 23:00: dönemin dışında. */
const BEFORE = new Date('2026-12-31T20:00:00Z');
const IN = new Date('2027-03-10T09:00:00Z');
const hours = (date: Date, h: number) => new Date(date.getTime() + h * 3_600_000);
const RANGE = { from: '2027-01-01', to: '2027-06-30' };

async function setup() {
  const { dbs, router } = memoryRouter();
  const db = dbs.TR;
  const service = new TransparencyService(
    router as unknown as DatabaseRouter,
    new AuditService(new PiiCrypto(testEnv())),
  );
  const notice = (n: number, reason: string, verifiedAt: Date, decision?: string, h = 0) =>
    db.dsaNotice.create({
      data: {
        id: id(100 + n),
        listingId: LISTING,
        reason,
        status: decision ? 'RESOLVED' : 'OPEN',
        decision: decision ?? null,
        verifiedAt,
        decidedAt: decision ? hours(verifiedAt, h) : null,
      } as never,
    });
  await notice(1, 'ILLEGAL_PRODUCT', FIRST, 'CONTENT_REMOVED', 10);
  await notice(2, 'ILLEGAL_PRODUCT', IN, 'NO_ACTION', 30);
  await notice(3, 'SCAM', IN);
  await notice(4, 'SCAM', BEFORE, 'CONTENT_REMOVED', 1);
  // Onaylanmamış bildirim sayılmaz.
  await db.dsaNotice.create({
    data: { id: id(105), listingId: LISTING, reason: 'SCAM', status: 'UNVERIFIED' } as never,
  });

  const penalty = (n: number, data: Record<string, unknown>) =>
    db.penalty.create({
      data: {
        id: id(200 + n),
        userId: USER,
        level: 'WARNING',
        reason: 'OTHER',
        source: 'MODERATOR',
        createdAt: IN,
        ...data,
      } as never,
    });
  await penalty(1, { level: 'RESTRICTION', reason: 'PROHIBITED_ITEM', dsaNoticeId: id(101) });
  await penalty(2, { level: 'RESTRICTION', reason: 'OFF_PLATFORM', source: 'AUTOMATED' });
  await penalty(3, { level: 'BAN', reason: 'FRAUD', revokedAt: hours(IN, 48) });
  await penalty(4, { createdAt: BEFORE });
  await db.penaltyAppeal.create({
    data: {
      penaltyId: id(203),
      userId: USER,
      statement: 'x',
      status: 'REVOKED',
      createdAt: IN,
      decidedAt: hours(IN, 48),
    } as never,
  });
  await db.penaltyAppeal.create({
    data: { penaltyId: id(201), userId: USER, statement: 'x', status: 'PENDING', createdAt: IN },
  } as never);

  await db.listingReport.create({
    data: {
      listingId: LISTING,
      reporterId: USER,
      reason: 'FRAUD',
      status: 'ACTIONED',
      createdAt: IN,
    },
  } as never);
  await db.listingReport.create({
    data: { listingId: LISTING, reporterId: USER, reason: 'FRAUD', createdAt: IN },
  } as never);
  await db.messageReport.create({
    data: {
      conversationId: id(20),
      side: 'BUYER',
      reason: 'OFF_PLATFORM_PAYMENT',
      status: 'DISMISSED',
      createdAt: IN,
    },
  } as never);
  await db.reviewReport.create({
    data: {
      reviewId: id(30),
      reporterId: USER,
      reporterMarket: 'TR',
      reason: 'OFFENSIVE',
      createdAt: IN,
    },
  } as never);

  await db.buyRequestReport.create({
    data: { requestId: id(60), reporterId: USER, reason: 'FALSE_CLAIM', createdAt: IN },
  } as never);
  await db.buyRequest.create({
    data: {
      id: id(60),
      buyerId: USER,
      categoryId: id(61),
      title: 'x',
      locale: 'tr',
      currency: 'TRY',
      status: 'HIDDEN',
      moderatedAt: IN,
      expiresAt: IN,
      createdAt: IN,
    },
  } as never);
  await db.questionReport.create({
    data: {
      questionId: id(50),
      reporterId: USER,
      reason: 'OFF_PLATFORM',
      status: 'ACTIONED',
      createdAt: IN,
    },
  } as never);
  await db.listingQuestion.create({
    data: {
      id: id(50),
      listingId: LISTING,
      text: 'x',
      locale: 'tr',
      status: 'HIDDEN',
      moderatedAt: IN,
      createdAt: BEFORE,
    },
  } as never);

  for (const reason of ['PROHIBITED_ITEM: Reçeteli ilaç', 'FRAUD', 'bilinmeyen']) {
    await db.listingEvent.create({
      data: {
        listingId: LISTING,
        fromStatus: 'ACTIVE',
        toStatus: 'REJECTED',
        reason,
        createdAt: IN,
      },
    } as never);
  }
  await db.listingEvent.create({
    data: {
      listingId: LISTING,
      toStatus: 'PENDING_REVIEW',
      reason: 'auto_moderation',
      createdAt: IN,
    },
  } as never);
  const flag = (source: string, resolution: string | null) =>
    db.listingFlag.create({
      data: { listingId: LISTING, source, code: 'X', resolution, createdAt: IN },
    } as never);
  await flag('TEXT', 'REJECTED');
  await flag('TEXT', 'APPROVED');
  await flag('FRAUD', null);
  await flag('REPORT', 'REJECTED');

  await db.review.create({
    data: {
      orderId: id(40),
      sellerId: USER,
      buyerId: id(2),
      rating: 1,
      locale: 'tr',
      flags: ['WEAPONS'],
      createdAt: IN,
    },
  } as never);
  await db.review.create({
    data: {
      orderId: id(41),
      sellerId: USER,
      buyerId: id(2),
      rating: 2,
      locale: 'tr',
      status: 'HIDDEN',
      moderatedAt: IN,
      createdAt: BEFORE,
    },
  } as never);

  for (const [day, monthlyUsers] of [
    ['2026-12-31', 999],
    ['2027-01-01', 100],
    ['2027-01-02', 201],
  ] as const) {
    await db.analyticsActiveDay.create({
      data: { day: new Date(`${day}T00:00:00Z`), users: 1, monthlyUsers },
    } as never);
  }
  return { db, service };
}

describe('transparencyRange', () => {
  it('varsayılan içinde bulunulan yarıyıl; verilen aralık finans kuralıyla düzeltilir', () => {
    expect(transparencyRange({}, TZ, new Date('2027-03-10T09:00:00Z'))).toEqual({
      from: '2027-01-01',
      to: '2027-03-10',
    });
    expect(transparencyRange({}, TZ, new Date('2027-09-01T09:00:00Z'))).toEqual({
      from: '2027-07-01',
      to: '2027-09-01',
    });
    // Ters aralık düzeltilir; gelecek gün bugüne çekilir.
    expect(
      transparencyRange(
        { from: '2027-12-31', to: '2027-01-01' },
        TZ,
        new Date('2027-03-10T09:00Z'),
      ),
    ).toEqual({ from: '2027-01-01', to: '2027-03-10' });
  });

  it('ortanca ve ret kodu', () => {
    expect(median([])).toBeNull();
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(rejectCodeOf('PROHIBITED_ITEM: not')).toBe('PROHIBITED_ITEM');
    expect(rejectCodeOf('FRAUD')).toBe('FRAUD');
    expect(rejectCodeOf('auto_moderation')).toBe('OTHER');
    expect(rejectCodeOf(null)).toBe('OTHER');
  });
});

describe('TransparencyService', () => {
  it('dönemde açılan kayıtları sayar; dönem dışı ve onaysız bildirim sayılmaz', async () => {
    const { service } = await setup();
    const report = await service.report('TR', RANGE, new Date('2027-07-15T09:00:00Z'));
    expect(report).toMatchObject({ from: '2027-01-01', to: '2027-06-30' });
    expect(report.activeRecipients).toEqual({ averageMonthly: 151, days: 2 });
    expect(report.notices.total).toBe(3);
    expect(report.notices.byReason.ILLEGAL_PRODUCT).toEqual({
      total: 2,
      removed: 1,
      noAction: 1,
      open: 0,
    });
    expect(report.notices.byReason.SCAM).toEqual({ total: 1, removed: 0, noAction: 0, open: 1 });
    expect(report.notices.medianHours).toBe(20);
    expect(report.notices.withPenalty).toBe(1);

    expect(report.userReports.listings.FRAUD).toEqual({
      total: 2,
      actioned: 1,
      dismissed: 0,
      open: 1,
    });
    expect(report.userReports.messages.OFF_PLATFORM_PAYMENT).toMatchObject({ dismissed: 1 });
    expect(report.userReports.reviews.OFFENSIVE).toMatchObject({ total: 1, open: 1 });
    expect(report.userReports.questions.OFF_PLATFORM).toMatchObject({ total: 1, actioned: 1 });

    expect(report.ownInitiative.listingRejections).toMatchObject({
      PROHIBITED_ITEM: 1,
      FRAUD: 1,
      OTHER: 1,
      PRICE: 0,
    });
    expect(report.ownInitiative.automatedFlags).toEqual({
      TEXT: { total: 2, confirmed: 1, cleared: 1, open: 0 },
      PHOTO_TEXT: { total: 0, confirmed: 0, cleared: 0, open: 0 },
      DUPLICATE_PHOTO: { total: 0, confirmed: 0, cleared: 0, open: 0 },
      FRAUD: { total: 1, confirmed: 0, cleared: 0, open: 1 },
    });
    expect(report.ownInitiative.reviewsHeld).toBe(1);
    expect(report.ownInitiative.reviewsHidden).toBe(1);
    expect(report.ownInitiative.questionsHidden).toBe(1);
    expect(report.userReports.buyRequests.FALSE_CLAIM).toMatchObject({ total: 1, open: 1 });
    expect(report.ownInitiative.buyRequestsHidden).toBe(1);

    expect(report.penalties.total).toBe(3);
    expect(report.penalties.byLevel.RESTRICTION).toEqual({ moderator: 1, automated: 1 });
    expect(report.penalties.byLevel.BAN).toEqual({ moderator: 1, automated: 0 });
    expect(report.penalties.byLevel.WARNING).toEqual({ moderator: 0, automated: 0 });
    expect(report.penalties.byReason).toMatchObject({
      PROHIBITED_ITEM: 1,
      OFF_PLATFORM: 1,
      FRAUD: 1,
    });
    expect(report.penalties.revoked).toBe(1);
    expect(report.appeals).toEqual({
      total: 2,
      upheld: 0,
      revoked: 1,
      pending: 1,
      medianHours: 48,
    });
  });

  it('boş dönemde sıfırlar ve boş ortanca', async () => {
    const { service } = await setup();
    const report = await service.report('TR', { from: '2025-01-01', to: '2025-06-30' });
    expect(report.notices.total).toBe(0);
    expect(report.notices.medianHours).toBeNull();
    expect(report.activeRecipients).toEqual({ averageMonthly: null, days: 0 });
    expect(report.appeals.medianHours).toBeNull();
  });

  it('xlsx dışa aktarımı istenen dilde ve denetim kaydına yazılır', async () => {
    const { db, service } = await setup();
    const result = await service.export(
      'TR',
      { ...RANGE, locale: 'bg' },
      moderator,
      META,
      new Date('2027-07-15T09:00:00Z'),
    );
    expect(result.fileName).toBe('doklad-za-prozrachnost-tr-2027-01-01-2027-06-30.xlsx');
    const files = unzipSync(Buffer.from(result.data, 'base64'));
    const workbook = strFromU8(files['xl/workbook.xml']!);
    expect(workbook).toContain('Обобщение');
    expect(workbook).toContain('Санкции');
    const summary = strFromU8(files['xl/worksheets/sheet1.xml']!);
    expect(summary).toContain('01.01.2027');
    expect(summary).toContain('Среден брой активни получатели');
    expect(db.auditLog.rows).toEqual([
      expect.objectContaining({
        action: 'transparency.exported',
        actorId: moderator.userId,
        metadata: { from: '2027-01-01', to: '2027-06-30', actorMarket: 'BG' },
      }),
    ]);
  });

  it('her dilde bütün sayfa başlıkları ve etiketler çevrilmiş', async () => {
    const { service } = await setup();
    const report = await service.report('TR', RANGE);
    for (const locale of ['tr', 'bg', 'en'] as const) {
      const sheets = transparencySheets(report, createTranslator(locale), locale, TZ);
      expect(sheets).toHaveLength(5);
      for (const sheet of sheets) {
        const texts = [
          sheet.name,
          ...sheet.columns.map((c) => c.header),
          ...sheet.rows.flatMap((row) => row.filter((v): v is string => typeof v === 'string')),
        ];
        // Çevrilmemiş anahtar, anahtarın kendisi olarak döner.
        expect(texts.filter((text) => /^[a-z]+(\.[A-Za-z_]+)+$/.test(text))).toEqual([]);
      }
    }
  });

  it('dışa aktarım şeması', () => {
    expect(transparencyExportSchema.safeParse({ locale: 'tr' }).success).toBe(true);
    expect(transparencyExportSchema.safeParse({ ...RANGE, locale: 'tr' }).success).toBe(true);
    expect(transparencyExportSchema.safeParse({ from: '2027-1-1', locale: 'tr' }).success).toBe(
      false,
    );
    expect(transparencyExportSchema.safeParse({ locale: 'tr', extra: 1 }).success).toBe(false);
  });
});
