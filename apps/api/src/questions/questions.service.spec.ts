import { encodeId } from '@argus/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../auth/auth.types.js';
import { compileRules } from '../moderation/scanner.js';
import {
  ListingQuestionsController,
  QuestionModerationController,
  QuestionsController,
} from './questions.controller.js';
import { QUESTIONS_PAGE, QuestionsService } from './questions.service.js';

const SELLER = '0190a000-0000-7000-8000-000000000001';
const ASKER = '0190a000-0000-7000-8000-000000000002';
const LISTING = '0190a000-0000-7000-8000-000000000003';
const QUESTION = '0190a000-0000-7000-8000-000000000004';
const OTHER = '0190a000-0000-7000-8000-000000000005';
const now = new Date('2027-02-10T10:00:00Z');
const META = { ip: '127.0.0.1', userAgent: 'test' };
const questionId = encodeId('TR', QUESTION);
const auth = (userId: string, market: 'TR' | 'BG' = 'TR'): AuthUser =>
  ({ userId, market, publicId: encodeId(market, userId), sessionId: 's' }) as AuthUser;

const listingRow = (patch: Record<string, unknown> = {}) => ({
  id: LISTING,
  title: 'Siyah deri bot',
  sellerId: SELLER,
  status: 'ACTIVE',
  seller: { status: 'ACTIVE' },
  ...patch,
});

const questionRow = (patch: Record<string, unknown> = {}) => ({
  id: QUESTION,
  listingId: LISTING,
  askerId: ASKER as string | null,
  text: 'Kalıbı dar mı?',
  locale: 'tr',
  status: 'PUBLISHED',
  answer: null as string | null,
  answeredAt: null as Date | null,
  createdAt: now,
  listing: listingRow(),
  ...patch,
});

function setup() {
  const state = {
    listing: listingRow() as Record<string, unknown> | null,
    question: questionRow() as Record<string, unknown> | null,
    page: [] as unknown[],
    kycLevel: 1 as number | null,
    /** Sıra: dakikalık, günlük, aynı ilanda cevap bekleyen. */
    counts: [0, 0, 0],
    changed: 1,
    openReports: 1,
    reopened: 0,
    blocked: { byA: false, byB: false },
  };
  const db = {
    listing: { findUnique: vi.fn(async () => state.listing) },
    user: {
      findUnique: vi.fn(async () =>
        state.kycLevel === null ? null : { kycLevel: state.kycLevel },
      ),
    },
    listingQuestion: {
      count: vi.fn(async () => state.counts.shift() ?? 0),
      findMany: vi.fn(async (_args?: unknown) => state.page),
      findUnique: vi.fn(async () => state.question),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => questionRow(data)),
      updateMany: vi.fn(async (_args?: unknown) => ({ count: state.changed })),
    },
    questionReport: {
      count: vi.fn(async () => state.openReports),
      create: vi.fn(async (_args?: unknown): Promise<unknown> => ({})),
      updateMany: vi.fn(async (_args?: unknown) => ({ count: state.reopened })),
    },
    profile: {
      findMany: vi.fn(async (_args?: unknown) => [
        { userId: ASKER, displayName: 'Ayşe Yılmaz' },
        { userId: SELLER, displayName: 'Deri Dünyası' },
      ]),
    },
    $queryRaw: vi.fn(async () => []),
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(db)),
  };
  const rule = (id: string, term: string, action: 'BLOCK' | 'REVIEW') =>
    ({ id, term, locale: null, wholeWord: false, action, reason: 'DRUGS' }) as const;
  const rules = {
    ruleSet: vi.fn(async () =>
      compileRules([rule('r1', 'kokain', 'BLOCK'), rule('r2', 'replika', 'REVIEW')]),
    ),
  };
  const blocks = { between: vi.fn(async () => state.blocked) };
  const notifications = { notifySafely: vi.fn(async (..._args: unknown[]) => undefined) };
  const audit = { record: vi.fn(async (..._args: unknown[]) => undefined) };
  const service = new QuestionsService(
    { db: () => db } as never,
    rules as never,
    blocks as never,
    notifications as never,
    audit as never,
  );
  return { service, state, db, notifications, audit };
}

let t: ReturnType<typeof setup>;
beforeEach(() => {
  t = setup();
});
const sent = () =>
  t.notifications.notifySafely.mock.calls.map(([to, message]) => [
    (to as { userId: string }).userId,
    (message as { type: string }).type,
  ]);

describe('Soru listesi', () => {
  it('soranın adı maskeli; silinen hesap ve adı bulunamayan hesap ayrılır', async () => {
    t.state.counts = [3];
    t.state.page = [
      questionRow({ answer: 'Tam kalıp.', answeredAt: now }),
      questionRow({ askerId: null }),
      questionRow({ askerId: OTHER }),
    ];
    const result = await t.service.list('TR', LISTING);
    expect(result).toMatchObject({ enabled: true, count: 3, nextCursor: null });
    expect(result.items.map((q) => q.author)).toEqual(['A*** Y***', null, '***']);
    expect(result.items[0]).toMatchObject({
      answer: 'Tam kalıp.',
      answeredAt: now.toISOString(),
    });
  });

  it('sayfa doluysa imleç döner; başka marketin imleci yok sayılır', async () => {
    t.state.page = Array.from({ length: QUESTIONS_PAGE + 1 }, () => questionRow({ askerId: null }));
    const first = await t.service.list('TR', LISTING);
    expect(first.items).toHaveLength(QUESTIONS_PAGE);
    expect(first.nextCursor).toBe(questionId);
    await t.service.list('TR', LISTING, questionId);
    expect(t.db.listingQuestion.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ cursor: { id: QUESTION }, skip: 1 }),
    );
    await t.service.list('TR', LISTING, encodeId('BG', QUESTION));
    expect(t.db.listingQuestion.findMany.mock.lastCall?.[0]).not.toHaveProperty('cursor');
  });

  it('yayında olmayan ilan, kapalı satıcı ve bozuk kimlik 404', async () => {
    await expect(t.service.list('TR', 'x')).rejects.toMatchObject({ status: 404 });
    for (const listing of [
      null,
      listingRow({ status: 'DRAFT' }),
      listingRow({ seller: { status: 'SUSPENDED' } }),
    ]) {
      t.state.listing = listing;
      await expect(t.service.list('TR', LISTING)).rejects.toMatchObject({ status: 404 });
    }
    t.state.listing = listingRow({ seller: { status: 'RESTRICTED' } });
    await expect(t.service.list('TR', LISTING)).resolves.toMatchObject({ enabled: true });
  });
});

describe('Soru sorma', () => {
  const ask = (text = 'Kalıbı dar mı?', user = auth(ASKER)) =>
    t.service.ask(user, 'tr', LISTING, text, now);

  it('soru yayınlanır, satıcıya bildirim gider', async () => {
    await expect(ask()).resolves.toMatchObject({ text: 'Kalıbı dar mı?', author: 'A*** Y***' });
    expect(sent()).toEqual([[SELLER, 'questionReceived']]);
  });

  it.each([
    ['kendi ilanı', () => ask('Soru?', auth(SELLER)), 'question.errors.ownListing'],
    [
      'satılmış ilan',
      () => {
        t.state.listing = listingRow({ status: 'SOLD' });
        return ask();
      },
      'question.errors.notActive',
    ],
    [
      'telefonu doğrulanmamış hesap',
      () => {
        t.state.kycLevel = 0;
        return ask();
      },
      'question.errors.phoneRequired',
    ],
    [
      'bulunamayan hesap',
      () => {
        t.state.kycLevel = null;
        return ask();
      },
      'question.errors.phoneRequired',
    ],
    [
      'soranın engeli',
      () => {
        t.state.blocked = { byA: true, byB: false };
        return ask();
      },
      'question.errors.blocked',
    ],
    [
      'satıcının engeli',
      () => {
        t.state.blocked = { byA: false, byB: true };
        return ask();
      },
      'question.errors.blocked',
    ],
    ['boş metin', () => ask('  \n '), 'common.errors.validation'],
    ['uzun metin', () => ask('a'.repeat(301)), 'common.errors.validation'],
    ['telefon numarası', () => ask('Beni ara 0532 123 45 67'), 'question.errors.contactInfo'],
    ['yasak ifade', () => ask('kokain var mı'), 'question.errors.prohibited'],
    ['şüpheli ifade', () => ask('replika mı'), 'question.errors.prohibited'],
    [
      'dakikalık sınır',
      () => {
        t.state.counts = [3, 3, 0];
        return ask();
      },
      'question.errors.tooMany',
    ],
    [
      'günlük sınır',
      () => {
        t.state.counts = [0, 40, 0];
        return ask();
      },
      'question.errors.tooMany',
    ],
    [
      'cevap bekleyen soru sınırı',
      () => {
        t.state.counts = [0, 3, 3];
        return ask();
      },
      'question.errors.tooManyOpen',
    ],
  ])('%s reddedilir, soru yazılmaz', async (_name, run, key) => {
    await expect(run()).rejects.toMatchObject({ key });
    expect(t.db.listingQuestion.create).not.toHaveBeenCalled();
    expect(t.notifications.notifySafely).not.toHaveBeenCalled();
  });
});

describe('Cevap', () => {
  const answer = (user = auth(SELLER), id: string = questionId) =>
    t.service.answer(user, 'tr', id, 'Tam kalıp.', now);

  it('satıcı cevaplar, sorana bildirim gider', async () => {
    await expect(answer()).resolves.toMatchObject({
      answer: 'Tam kalıp.',
      answeredAt: now.toISOString(),
    });
    expect(sent()).toEqual([[ASKER, 'questionAnswered']]);
  });

  it('soran hesabını silmişse bildirim gitmez', async () => {
    t.state.question = questionRow({ askerId: null });
    await expect(answer()).resolves.toMatchObject({ author: null });
    expect(sent()).toEqual([]);
  });

  it('satıcı olmayan, gizli soru, bozuk ve başka marketin kimliği 404', async () => {
    await expect(answer(auth(OTHER))).rejects.toMatchObject({ status: 404 });
    await expect(answer(auth(SELLER), 'x')).rejects.toMatchObject({ status: 404 });
    await expect(answer(auth(SELLER), encodeId('BG', QUESTION))).rejects.toMatchObject({
      status: 404,
    });
    t.state.question = questionRow({ status: 'HIDDEN' });
    await expect(answer()).rejects.toMatchObject({ status: 404 });
    t.state.question = null;
    await expect(answer()).rejects.toMatchObject({ status: 404 });
  });

  it('ikinci cevap reddedilir; aynı anda gelen de', async () => {
    t.state.question = questionRow({ answer: 'Eski' });
    await expect(answer()).rejects.toMatchObject({ key: 'question.errors.alreadyAnswered' });
    t.state.question = questionRow();
    t.state.changed = 0;
    await expect(answer()).rejects.toMatchObject({ key: 'question.errors.alreadyAnswered' });
    expect(sent()).toEqual([]);
  });
});

describe('Şikâyet', () => {
  const report = (input: { reason: 'OFFENSIVE' | 'OTHER'; note?: string }, user = auth(OTHER)) =>
    t.service.report(user, questionId, input as never, now);

  it('yeni şikâyet yazılır; karara bağlanmış olan yeniden açılır', async () => {
    await report({ reason: 'OFFENSIVE' });
    expect(t.db.questionReport.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ reason: 'OFFENSIVE', note: null, reporterId: OTHER }),
    });
    t.db.questionReport.create.mockClear();
    t.state.reopened = 1;
    await report({ reason: 'OTHER', note: 'Yanıltıcı' });
    expect(t.db.questionReport.create).not.toHaveBeenCalled();
  });

  it('gizli soru, kendi cevapsız sorusu ve notsuz "diğer" reddedilir', async () => {
    await expect(report({ reason: 'OFFENSIVE' }, auth(ASKER))).rejects.toMatchObject({
      key: 'question.errors.ownQuestion',
    });
    await expect(report({ reason: 'OTHER' })).rejects.toMatchObject({
      key: 'question.errors.reportNoteRequired',
    });
    await expect(report({ reason: 'OFFENSIVE', note: 'a'.repeat(5000) })).rejects.toMatchObject({
      key: 'common.errors.validation',
    });
    t.state.question = questionRow({ status: 'HIDDEN' });
    await expect(report({ reason: 'OFFENSIVE' })).rejects.toMatchObject({ status: 404 });
  });

  it('soran, satıcının cevabını şikâyet edebilir', async () => {
    t.state.question = questionRow({ answer: 'Cevap' });
    await expect(report({ reason: 'OFFENSIVE' }, auth(ASKER))).resolves.toBeUndefined();
  });

  it('açık şikâyet varken ikincisi 409; başka hata olduğu gibi çıkar', async () => {
    t.db.questionReport.create.mockRejectedValueOnce({ code: 'P2002' });
    await expect(report({ reason: 'OFFENSIVE' })).rejects.toMatchObject({
      key: 'question.errors.alreadyReported',
    });
    t.db.questionReport.create.mockRejectedValueOnce(new Error('db down'));
    await expect(report({ reason: 'OFFENSIVE' })).rejects.toThrow('db down');
  });
});

describe('Moderatör kuyruğu ve karar', () => {
  const decide = (
    decision: 'PUBLISH' | 'HIDE' | 'REMOVE_ANSWER',
    note?: string,
    actor = auth(OTHER),
  ) => t.service.decide('TR', questionId, decision, note, actor, META as never, now);

  it('kuyruk tarafları ve şikâyetleri taşır; sayfa doluysa sonraki sayfa', async () => {
    const reports = [{ reason: 'OFFENSIVE', note: null, createdAt: now }];
    t.state.page = [
      questionRow({ reports }),
      questionRow({ askerId: null, reports, listing: listingRow({ sellerId: OTHER }) }),
    ];
    const first = await t.service.queue('TR');
    expect(first.nextPage).toBeNull();
    expect(first.items[0]).toMatchObject({
      asker: { name: 'Ayşe Yılmaz' },
      seller: { name: 'Deri Dünyası' },
      reports: [{ reason: 'OFFENSIVE', createdAt: now.toISOString() }],
    });
    expect(first.items[1]).toMatchObject({ asker: null, seller: { name: null } });
    t.state.page = Array.from({ length: QUESTIONS_PAGE + 1 }, () => questionRow({ reports }));
    await expect(t.service.queue('TR', 1)).resolves.toMatchObject({ nextPage: 2 });
  });

  it('yayında bırakma şikâyetleri reddeder, kimseye bildirim gitmez', async () => {
    await expect(decide('PUBLISH')).resolves.toEqual({ status: 'PUBLISHED', answer: null });
    expect(t.db.questionReport.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'DISMISSED' }) }),
    );
    expect(sent()).toEqual([]);
  });

  it('gizleme: soran ve cevabı da kalkan satıcı gerekçeyi alır', async () => {
    t.state.question = questionRow({ answer: 'Cevap' });
    await expect(decide('HIDE', 'Hakaret içeriyor')).resolves.toMatchObject({ status: 'HIDDEN' });
    expect(sent()).toEqual([
      [ASKER, 'questionHidden'],
      [SELLER, 'questionAnswerRemoved'],
    ]);
  });

  it('cevabı kaldırma: yalnızca satıcıya; başka marketin görevlisi kayda geçer', async () => {
    t.state.question = questionRow({ answer: 'Cevap' });
    await expect(decide('REMOVE_ANSWER', 'Yanıltıcı bilgi', auth(OTHER, 'BG'))).resolves.toEqual({
      status: 'PUBLISHED',
      answer: null,
    });
    expect(sent()).toEqual([[SELLER, 'questionAnswerRemoved']]);
    expect(t.audit.record.mock.lastCall?.[2]).toMatchObject({
      metadata: { decision: 'REMOVE_ANSWER', actorMarket: 'BG' },
    });
  });

  it('silinmiş hesabın sorusu gizlenince bildirim gitmez', async () => {
    t.state.question = questionRow({ askerId: null });
    await decide('HIDE', 'Hakaret içeriyor');
    expect(sent()).toEqual([]);
  });

  it('gerekçesiz kaldırma, cevapsız soruda cevap kaldırma ve eski ekran reddedilir', async () => {
    await expect(decide('HIDE')).rejects.toMatchObject({ key: 'common.errors.validation' });
    await expect(decide('HIDE', '   ')).rejects.toMatchObject({ key: 'common.errors.validation' });
    await expect(decide('REMOVE_ANSWER', 'Yanıltıcı bilgi')).rejects.toMatchObject({
      key: 'question.errors.noAnswer',
    });
    t.state.changed = 0;
    await expect(decide('HIDE', 'Hakaret içeriyor')).rejects.toMatchObject({
      key: 'question.errors.nothingToReview',
    });
    t.state.openReports = 0;
    await expect(decide('PUBLISH')).rejects.toMatchObject({
      key: 'question.errors.nothingToReview',
    });
    t.state.question = questionRow({ status: 'HIDDEN' });
    await expect(decide('HIDE', 'Hakaret içeriyor')).rejects.toMatchObject({
      key: 'question.errors.nothingToReview',
    });
    expect(sent()).toEqual([]);
  });
});

describe('Uç noktalar', () => {
  const calls = { list: vi.fn(), queue: vi.fn(), ask: vi.fn(), answer: vi.fn(), report: vi.fn() };
  const ctx = { market: 'TR', locale: 'tr' } as never;

  it('bozuk imleç ve sayfa yok sayılır, market büyük harfe çevrilir', () => {
    const listing = new ListingQuestionsController(calls as never);
    listing.list(ctx, LISTING, questionId);
    listing.list(ctx, LISTING, 'a'.repeat(65));
    listing.list(ctx, LISTING, ['x']);
    expect(calls.list.mock.calls.map((call) => call[2])).toEqual([
      questionId,
      undefined,
      undefined,
    ]);
    const admin = new QuestionModerationController(calls as never);
    for (const page of ['2', '-1', '1.5', '1000', 'x', undefined]) admin.queue('tr', page);
    expect(calls.queue.mock.calls).toEqual([
      ['TR', 2],
      ['TR', 0],
      ['TR', 0],
      ['TR', 0],
      ['TR', 0],
      ['TR', 0],
    ]);
  });

  it('metin isteğin diliyle servise geçer', async () => {
    const user = auth(ASKER);
    new ListingQuestionsController(calls as never).ask(user, ctx, LISTING, { text: 'Soru?' });
    expect(calls.ask).toHaveBeenCalledWith(user, 'tr', LISTING, 'Soru?');
    const own = new QuestionsController(calls as never);
    own.answer(user, ctx, questionId, { text: 'Cevap' });
    expect(calls.answer).toHaveBeenCalledWith(user, 'tr', questionId, 'Cevap');
    await own.report(user, questionId, { reason: 'OFFENSIVE' } as never);
    expect(calls.report).toHaveBeenCalledWith(user, questionId, { reason: 'OFFENSIVE' });
  });
});
