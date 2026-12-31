import { encodeId } from '@argus/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../auth/auth.types.js';
import { compileRules } from '../moderation/scanner.js';
import { ReviewsService } from './reviews.service.js';

const SELLER = '0190a000-0000-7000-8000-000000000001';
const BUYER = '0190a000-0000-7000-8000-000000000002';
const ORDER = '0190a000-0000-7000-8000-000000000003';
const REVIEW = '0190a000-0000-7000-8000-000000000004';
const OTHER = '0190a000-0000-7000-8000-000000000005';
const now = new Date('2027-02-10T10:00:00Z');
const HOUR_MS = 3_600_000;
const META = { ip: '127.0.0.1', userAgent: 'test' };

const auth = (userId: string, market: 'TR' | 'BG' = 'TR'): AuthUser =>
  ({ userId, market, publicId: encodeId(market, userId), sessionId: 's' }) as AuthUser;
const orderId = encodeId('TR', ORDER);
const reviewId = encodeId('TR', REVIEW);

const orderRow = (patch: Record<string, unknown> = {}) => ({
  id: ORDER,
  sellerId: SELLER,
  buyerId: BUYER,
  status: 'COMPLETED',
  fulfillment: 'SHIPPING',
  listingTitle: 'Siyah deri bot',
  buyerTotalMinor: 250_000n,
  sellerNetMinor: 237_500n,
  currency: 'TRY',
  quantity: 1,
  paidAt: new Date(now.getTime() - 5 * 24 * HOUR_MS),
  completedAt: new Date(now.getTime() - 24 * HOUR_MS),
  cancelledAt: null,
  ...patch,
});

const reviewRow = (patch: Record<string, unknown> = {}) => ({
  id: REVIEW,
  orderId: ORDER,
  sellerId: SELLER,
  buyerId: BUYER,
  rating: 4,
  comment: 'Hızlı kargo',
  locale: 'tr',
  status: 'PUBLISHED',
  flags: [],
  reply: null,
  repliedAt: null,
  editedAt: null,
  createdAt: new Date(now.getTime() - HOUR_MS),
  photos: [] as unknown[],
  ...patch,
});

const photoRow = (id: string, flags: string[] = []) => ({
  id,
  publicKey: `public/reviews/tr/${ORDER}/${id}`,
  width: 1200,
  height: 900,
  flags,
});

function setup() {
  const state = {
    order: orderRow() as Record<string, unknown> | null,
    review: null as Record<string, unknown> | null,
    events: ['paid', 'approved'],
  };
  const db = {
    order: {
      findUnique: vi.fn(async () => state.order),
      findUniqueOrThrow: vi.fn(async () => state.order),
    },
    orderEvent: { findMany: vi.fn(async () => state.events.map((event) => ({ event }))) },
    review: {
      findUnique: vi.fn(async () => state.review),
      findUniqueOrThrow: vi.fn(async () => state.review),
      findMany: vi.fn(async (_args?: unknown) => [] as unknown[]),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        state.review = reviewRow({ ...data, photos: [], createdAt: now });
        return state.review;
      }),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        state.review = { ...state.review, ...data };
        return state.review;
      }),
      updateMany: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        state.review = { ...state.review, ...data };
        return { count: 1 };
      }),
      count: vi.fn(async (_args?: unknown) => 0),
      aggregate: vi.fn(async (_args?: unknown) => ({
        _avg: { rating: 4.66 as number | null },
        _count: { _all: 3 },
      })),
    },
    reviewPhoto: {
      findMany: vi.fn(async (_args?: unknown) => [] as unknown[]),
      deleteMany: vi.fn(async (_args?: unknown) => ({ count: 0 })),
      createMany: vi.fn(async (_args?: unknown) => ({ count: 0 })),
      updateMany: vi.fn(async (_args?: unknown) => ({ count: 0 })),
    },
    reviewReport: {
      create: vi.fn(async () => ({})),
      count: vi.fn(async () => 0),
      updateMany: vi.fn(async (_args?: unknown) => ({ count: 0 })),
    },
    user: { findUnique: vi.fn(async () => ({ status: 'ACTIVE' }) as { status: string } | null) },
    profile: {
      findMany: vi.fn(async () => [
        { userId: BUYER, displayName: 'Ayşe Yılmaz' },
        { userId: SELLER, displayName: 'Deri Dünyası' },
      ]),
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(db)),
  };
  const rules = {
    ruleSet: vi.fn(async () =>
      compileRules([
        {
          id: 'r1',
          term: 'kokain',
          locale: null,
          wholeWord: false,
          action: 'BLOCK',
          reason: 'DRUGS',
        },
        {
          id: 'r2',
          term: 'tabanca',
          locale: 'tr',
          wholeWord: false,
          action: 'REVIEW',
          reason: 'WEAPONS',
        },
      ]),
    ),
  };
  const stats = {
    forSeller: vi.fn(async () => ({ average: null, count: 0, distribution: [0, 0, 0, 0, 0] })),
    invalidate: vi.fn(async () => undefined),
  };
  const notifications = { notifySafely: vi.fn(async () => undefined) };
  const audit = { record: vi.fn(async () => undefined) };
  type Photo = ReturnType<typeof photoRow>;
  const photos = {
    createUpload: vi.fn(async () => ({ key: 'k' })),
    prepare: vi.fn(
      async (_m: string, _l: string, _o: string, wanted: string[], current: Photo[] = []) => {
        const added = wanted
          .filter((ref) => !current.some((photo) => photo.id === ref))
          .map((ref) => photoRow(ref, ref === 'silah' ? ['WEAPONS'] : []));
        const all = [...current, ...added];
        return {
          photos: wanted.map((ref) => all.find((photo) => photo.id === ref)!),
          added,
          removed: current.filter((photo) => !wanted.includes(photo.id)),
        };
      },
    ),
    remove: vi.fn(async (_photos: unknown) => undefined),
    view: vi.fn((photo: Photo) => ({ id: photo.id })),
  };
  const service = new ReviewsService(
    { db: vi.fn(() => db) } as never,
    rules as never,
    stats as never,
    notifications as never,
    audit as never,
    photos as never,
  );
  const sent = () =>
    notifications.notifySafely.mock.calls.map((call) => {
      const [to, input] = call as unknown as [{ userId: string }, { type: string }];
      return [input.type, to.userId];
    });
  return { service, db, state, stats, notifications, audit, photos, sent };
}

const code = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    const e = error as { key?: string; getStatus?: () => number };
    return [e.key, e.getStatus?.()];
  }
  return ['ok'];
};

let t: ReturnType<typeof setup>;
beforeEach(() => {
  t = setup();
});

describe('forOrder', () => {
  it('alıcıya yazma hakkı ve son tarih', async () => {
    const card = await t.service.forOrder(auth(BUYER), orderId, now);
    expect(card).toMatchObject({ role: 'buyer', canWrite: true, canReply: false, review: null });
    expect(card.deadline).toBe('2027-03-11T10:00:00.000Z');
  });

  it('satıcı bekleyen yorumu görmez; yayındakine yanıt verebilir', async () => {
    t.state.review = reviewRow({ status: 'PENDING' });
    expect(await t.service.forOrder(auth(SELLER), orderId, now)).toMatchObject({
      role: 'seller',
      canReply: false,
      review: null,
    });
    t.state.review = reviewRow();
    expect(await t.service.forOrder(auth(SELLER), orderId, now)).toMatchObject({
      canReply: true,
      editableUntil: null,
      review: { rating: 4 },
    });
  });

  it('alıcı kendi yorumunu düzenleme süresiyle görür', async () => {
    t.state.review = reviewRow();
    const card = await t.service.forOrder(auth(BUYER), orderId, now);
    expect(card).toMatchObject({ canWrite: false, review: { status: 'PUBLISHED' } });
    expect(card.editableUntil).not.toBeNull();
  });

  it('taraf olmayan, başka market, ödenmemişte satıcı 404', async () => {
    expect(await code(t.service.forOrder(auth(OTHER), orderId, now))).toEqual([
      'common.errors.notFound',
      404,
    ]);
    expect(await code(t.service.forOrder(auth(BUYER, 'BG'), orderId, now))).toEqual([
      'common.errors.notFound',
      404,
    ]);
    expect(await code(t.service.forOrder(auth(BUYER), 'bozuk', now))).toEqual([
      'common.errors.notFound',
      404,
    ]);
    t.state.order = orderRow({ paidAt: null, status: 'CANCELLED' });
    expect(await code(t.service.forOrder(auth(SELLER), orderId, now))).toEqual([
      'common.errors.notFound',
      404,
    ]);
    t.state.order = null;
    expect(await code(t.service.forOrder(auth(BUYER), orderId, now))).toEqual([
      'common.errors.notFound',
      404,
    ]);
  });

  it('açık siparişte hak yok', async () => {
    t.state.order = orderRow({ status: 'SHIPPED', completedAt: null });
    expect(await t.service.forOrder(auth(BUYER), orderId, now)).toMatchObject({
      canWrite: false,
      deadline: null,
    });
  });
});

describe('create', () => {
  it('yayınlar, istatistiği siler, satıcıya yıldızla bildirir', async () => {
    const view = await t.service.create(
      auth(BUYER),
      'tr',
      orderId,
      { rating: 5, comment: '  Çok iyi  ' },
      now,
    );
    expect(view).toMatchObject({ rating: 5, comment: 'Çok iyi', status: 'PUBLISHED' });
    expect(t.stats.invalidate).toHaveBeenCalledWith('TR', SELLER);
    expect(t.sent()).toEqual([['reviewReceived', SELLER]]);
    const [, input] = t.notifications.notifySafely.mock.calls[0] as unknown as [
      unknown,
      { data: { rating: number } },
    ];
    expect(input.data.rating).toBe(5);
  });

  it('metinsiz yorum', async () => {
    const view = await t.service.create(auth(BUYER), 'tr', orderId, { rating: 3 }, now);
    expect(view.comment).toBeNull();
  });

  it('şüpheli ifade onaya düşer, bildirim gitmez', async () => {
    const view = await t.service.create(
      auth(BUYER),
      'tr',
      orderId,
      { rating: 2, comment: 'Kutudan tabanca çıktı' },
      now,
    );
    expect(view.status).toBe('PENDING');
    expect(t.db.review.create.mock.calls[0]?.[0]).toMatchObject({ data: { flags: ['WEAPONS'] } });
    expect(t.sent()).toEqual([]);
  });

  it('iletişim bilgisi, yasak kural ve uzun metin 400', async () => {
    expect(
      await code(
        t.service.create(
          auth(BUYER),
          'tr',
          orderId,
          { rating: 2, comment: 'TR33 0006 1005 1978 6457 8413 26' },
          now,
        ),
      ),
    ).toEqual(['review.errors.contactInfo', 400]);
    expect(
      await code(
        t.service.create(auth(BUYER), 'tr', orderId, { rating: 2, comment: 'kokain' }, now),
      ),
    ).toEqual(['review.errors.prohibited', 400]);
    expect(
      await code(
        t.service.create(auth(BUYER), 'tr', orderId, { rating: 2, comment: 'a'.repeat(1001) }, now),
      ),
    ).toEqual(['common.errors.validation', 400]);
  });

  it('satıcı yazamaz; hak yok 403; süre doldu 409; ikinci yorum 409', async () => {
    expect(await code(t.service.create(auth(SELLER), 'tr', orderId, { rating: 5 }, now))).toEqual([
      'common.errors.notFound',
      404,
    ]);
    t.state.events = ['paid', 'depositForfeited'];
    expect(await code(t.service.create(auth(BUYER), 'tr', orderId, { rating: 5 }, now))).toEqual([
      'review.errors.notEligible',
      403,
    ]);
    t.state.events = ['paid', 'approved'];
    const late = new Date(now.getTime() + 40 * 24 * HOUR_MS);
    expect(await code(t.service.create(auth(BUYER), 'tr', orderId, { rating: 5 }, late))).toEqual([
      'review.errors.windowClosed',
      409,
    ]);
    t.db.review.create.mockRejectedValueOnce(Object.assign(new Error('unique'), { code: 'P2002' }));
    expect(await code(t.service.create(auth(BUYER), 'tr', orderId, { rating: 5 }, now))).toEqual([
      'review.errors.alreadyReviewed',
      409,
    ]);
    t.db.review.create.mockRejectedValueOnce(new Error('db down'));
    expect(await code(t.service.create(auth(BUYER), 'tr', orderId, { rating: 5 }, now))).toEqual([
      undefined,
      undefined,
    ]);
  });
});

describe('edit', () => {
  it('süresinde düzenler ve yeniden tarar', async () => {
    t.state.review = reviewRow();
    const view = await t.service.edit(
      auth(BUYER),
      'tr',
      orderId,
      { rating: 2, comment: 'Oyuncak tabanca geldi' },
      now,
    );
    expect(view).toMatchObject({ rating: 2, status: 'PENDING' });
    expect(view.editedAt).toBe(now.toISOString());
    expect(t.stats.invalidate).toHaveBeenCalledWith('TR', SELLER);
  });

  it('yorum yok 404, süre doldu veya yanıt yarışı 409, satıcı 404', async () => {
    expect(await code(t.service.edit(auth(BUYER), 'tr', orderId, { rating: 2 }, now))).toEqual([
      'common.errors.notFound',
      404,
    ]);
    t.state.review = reviewRow({ createdAt: new Date(now.getTime() - 49 * HOUR_MS) });
    expect(await code(t.service.edit(auth(BUYER), 'tr', orderId, { rating: 2 }, now))).toEqual([
      'review.errors.notEditable',
      409,
    ]);
    t.state.review = reviewRow();
    t.db.review.updateMany.mockResolvedValueOnce({ count: 0 });
    expect(await code(t.service.edit(auth(BUYER), 'tr', orderId, { rating: 2 }, now))).toEqual([
      'review.errors.notEditable',
      409,
    ]);
    expect(await code(t.service.edit(auth(SELLER), 'tr', orderId, { rating: 2 }, now))).toEqual([
      'common.errors.notFound',
      404,
    ]);
  });
});

describe('fotoğraflar', () => {
  it('yükleme adresi yalnızca yazabilen ya da düzenleyebilen alıcıya', async () => {
    const ticket = () => t.service.photoUpload(auth(BUYER), orderId, 'image/jpeg', 1000, now);
    await expect(ticket()).resolves.toEqual({ key: 'k' });
    expect(t.photos.createUpload).toHaveBeenCalledWith('TR', ORDER, 'image/jpeg', 1000);
    t.state.review = reviewRow();
    await expect(ticket()).resolves.toEqual({ key: 'k' });
    t.state.review = reviewRow({ reply: 'Teşekkürler' });
    expect(await code(ticket())).toEqual(['review.errors.notEditable', 409]);
    expect(
      await code(t.service.photoUpload(auth(SELLER), orderId, 'image/jpeg', 1000, now)),
    ).toEqual(['review.errors.notEditable', 409]);
  });

  it('yorumla birlikte sırayla kaydedilir; fotoğraftaki şüpheli yazı onaya düşürür', async () => {
    const view = await t.service.create(
      auth(BUYER),
      'tr',
      orderId,
      { rating: 5, photos: ['a', 'silah'] },
      now,
    );
    expect(view).toMatchObject({ status: 'PENDING', photos: [{ id: 'a' }, { id: 'silah' }] });
    expect(t.db.review.create.mock.calls[0]?.[0]).toMatchObject({
      data: {
        flags: ['WEAPONS'],
        photos: {
          create: [
            { id: 'a', sortOrder: 0 },
            { id: 'silah', sortOrder: 1 },
          ],
        },
      },
    });
    expect(t.photos.remove).not.toHaveBeenCalled();
  });

  it('yorum kaydedilemezse yazılan dosyalar silinir', async () => {
    t.db.review.create.mockRejectedValueOnce(Object.assign(new Error('unique'), { code: 'P2002' }));
    expect(
      await code(t.service.create(auth(BUYER), 'tr', orderId, { rating: 5, photos: ['a'] }, now)),
    ).toEqual(['review.errors.alreadyReviewed', 409]);
    expect(t.photos.remove).toHaveBeenCalledWith([photoRow('a')]);
  });

  it('düzenlemede çıkarılan silinir, kalan ve yeni verilen sırada durur', async () => {
    t.state.review = reviewRow({ photos: [photoRow('a'), photoRow('b')] });
    const view = await t.service.edit(
      auth(BUYER),
      'tr',
      orderId,
      { rating: 4, photos: ['yeni', 'b'] },
      now,
    );
    expect(view.photos).toEqual([{ id: 'yeni' }, { id: 'b' }]);
    expect(t.db.reviewPhoto.deleteMany).toHaveBeenCalledWith({ where: { reviewId: REVIEW } });
    expect(t.db.reviewPhoto.createMany.mock.calls[0]?.[0]).toMatchObject({
      data: [
        { id: 'yeni', reviewId: REVIEW, sortOrder: 0 },
        { id: 'b', reviewId: REVIEW, sortOrder: 1 },
      ],
    });
    expect(t.photos.remove).toHaveBeenCalledWith([photoRow('a')]);
  });

  it('bütün fotoğraflar çıkarılabilir', async () => {
    t.state.review = reviewRow({ photos: [photoRow('a')] });
    const view = await t.service.edit(auth(BUYER), 'tr', orderId, { rating: 4, photos: [] }, now);
    expect(view.photos).toEqual([]);
    expect(t.db.reviewPhoto.createMany).not.toHaveBeenCalled();
  });

  it('alan gelmezse fotoğraflar kalır; onaylanmamış fotoğraf metin düzenlenince yayına girmez', async () => {
    t.state.review = reviewRow({ status: 'PENDING', photos: [photoRow('a', ['WEAPONS'])] });
    const view = await t.service.edit(auth(BUYER), 'tr', orderId, { rating: 4 }, now);
    expect(view).toMatchObject({ status: 'PENDING', photos: [{ id: 'a' }] });
    expect(t.db.reviewPhoto.deleteMany).not.toHaveBeenCalled();
  });

  it('düzenleme yarışı kaybedilirse veya hata olursa yeni dosyalar silinir', async () => {
    t.state.review = reviewRow();
    const edit = () =>
      code(t.service.edit(auth(BUYER), 'tr', orderId, { rating: 2, photos: ['a'] }, now));
    t.db.review.updateMany.mockResolvedValueOnce({ count: 0 });
    expect(await edit()).toEqual(['review.errors.notEditable', 409]);
    t.db.review.updateMany.mockRejectedValueOnce(new Error('db down'));
    expect(await edit()).toEqual([undefined, undefined]);
    expect(t.photos.remove.mock.calls).toEqual([[[photoRow('a')]], [[photoRow('a')]]]);
  });

  it('moderatör fotoğrafları kaldırır; yayınlayınca işaretleri kalkar', async () => {
    const decide = (decision: 'REMOVE_PHOTOS' | 'PUBLISH') =>
      t.service.decide('TR', reviewId, decision, undefined, auth(OTHER), META, now);
    t.state.review = reviewRow({ status: 'PENDING' });
    expect(await code(decide('REMOVE_PHOTOS'))).toEqual(['review.errors.noPhotos', 409]);
    t.db.reviewPhoto.findMany.mockResolvedValueOnce([photoRow('a')]);
    await expect(decide('REMOVE_PHOTOS')).resolves.toMatchObject({ status: 'PENDING' });
    expect(t.db.reviewPhoto.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['a'] } } });
    expect(t.photos.remove).toHaveBeenCalledWith([photoRow('a')]);
    await decide('PUBLISH');
    expect(t.db.reviewPhoto.updateMany).toHaveBeenCalledWith({
      where: { reviewId: REVIEW },
      data: { flags: [] },
    });
  });
});

describe('reply', () => {
  beforeEach(() => {
    t.state.review = reviewRow();
  });

  it('satıcı bir kez yanıtlar, alıcıya bildirim', async () => {
    const view = await t.service.reply(auth(SELLER), reviewId, ' Teşekkürler ', now);
    expect(view.reply).toBe('Teşekkürler');
    expect(t.sent()).toEqual([['reviewReply', BUYER]]);
  });

  it('satıcı dışı, başka market, bilinmeyen yorum 404', async () => {
    expect(await code(t.service.reply(auth(BUYER), reviewId, 'x', now))).toEqual([
      'common.errors.notFound',
      404,
    ]);
    expect(await code(t.service.reply(auth(SELLER, 'BG'), reviewId, 'x', now))).toEqual([
      'common.errors.notFound',
      404,
    ]);
    expect(await code(t.service.reply(auth(SELLER), 'bozuk', 'x', now))).toEqual([
      'common.errors.notFound',
      404,
    ]);
    t.state.review = null;
    expect(await code(t.service.reply(auth(SELLER), reviewId, 'x', now))).toEqual([
      'common.errors.notFound',
      404,
    ]);
  });

  it('yayında olmayan, yanıtlanmış ve yarış 409', async () => {
    t.state.review = reviewRow({ status: 'PENDING' });
    expect(await code(t.service.reply(auth(SELLER), reviewId, 'x', now))).toEqual([
      'review.errors.notReplyable',
      409,
    ]);
    t.state.review = reviewRow({ reply: 'Önceki' });
    expect(await code(t.service.reply(auth(SELLER), reviewId, 'x', now))).toEqual([
      'review.errors.alreadyReplied',
      409,
    ]);
    t.state.review = reviewRow();
    t.db.review.updateMany.mockResolvedValueOnce({ count: 0 });
    expect(await code(t.service.reply(auth(SELLER), reviewId, 'Merhaba', now))).toEqual([
      'review.errors.alreadyReplied',
      409,
    ]);
  });

  it('boş, uzun, iletişim ve şüpheli ifade reddedilir', async () => {
    expect(await code(t.service.reply(auth(SELLER), reviewId, '   ', now))).toEqual([
      'common.errors.validation',
      400,
    ]);
    expect(await code(t.service.reply(auth(SELLER), reviewId, 'a'.repeat(501), now))).toEqual([
      'common.errors.validation',
      400,
    ]);
    expect(
      await code(t.service.reply(auth(SELLER), reviewId, 'Bana 0532 123 45 67 yazın', now)),
    ).toEqual(['review.errors.contactInfo', 400]);
    expect(await code(t.service.reply(auth(SELLER), reviewId, 'tabanca değildi', now))).toEqual([
      'review.errors.prohibited',
      400,
    ]);
  });
});

describe('report', () => {
  beforeEach(() => {
    t.state.review = reviewRow();
  });

  it('başka marketten de şikâyet', async () => {
    await t.service.report(auth(OTHER, 'BG'), reviewId, { reason: 'OFFENSIVE', note: ' Küfür ' });
    expect(t.db.reviewReport.create).toHaveBeenCalledWith({
      data: {
        reviewId: REVIEW,
        reporterId: OTHER,
        reporterMarket: 'BG',
        reason: 'OFFENSIVE',
        note: 'Küfür',
      },
    });
  });

  it('kendi yorumu, açıklamasız "diğer", uzun not, ikinci şikâyet, görünmeyen yorum', async () => {
    expect(await code(t.service.report(auth(BUYER), reviewId, { reason: 'OFFENSIVE' }))).toEqual([
      'review.errors.ownReview',
      400,
    ]);
    expect(await code(t.service.report(auth(OTHER), reviewId, { reason: 'OTHER' }))).toEqual([
      'review.errors.reportNoteRequired',
      400,
    ]);
    expect(
      await code(
        t.service.report(auth(OTHER), reviewId, { reason: 'OTHER', note: 'a'.repeat(501) }),
      ),
    ).toEqual(['common.errors.validation', 400]);
    t.db.reviewReport.create.mockRejectedValueOnce(
      Object.assign(new Error('u'), { code: 'P2002' }),
    );
    expect(await code(t.service.report(auth(OTHER), reviewId, { reason: 'OFFENSIVE' }))).toEqual([
      'review.errors.alreadyReported',
      409,
    ]);
    t.db.reviewReport.create.mockRejectedValueOnce(new Error('db down'));
    expect(await code(t.service.report(auth(OTHER), reviewId, { reason: 'OFFENSIVE' }))).toEqual([
      undefined,
      undefined,
    ]);
    t.state.review = reviewRow({ status: 'HIDDEN' });
    expect(await code(t.service.report(auth(OTHER), reviewId, { reason: 'OFFENSIVE' }))).toEqual([
      'common.errors.notFound',
      404,
    ]);
  });
});

describe('listForSeller', () => {
  it('yayındaki yorumlar, maskeli ad, imleç ve yıldız süzgeci', async () => {
    const rows = Array.from({ length: 21 }, (_, i) => ({
      ...reviewRow({ id: `0190a000-0000-7000-8000-0000000001${String(i).padStart(2, '0')}` }),
      order: { listingTitle: 'Siyah deri bot' },
    }));
    t.db.review.findMany.mockResolvedValueOnce(rows);
    const cursor = encodeId('TR', REVIEW);
    const page = await t.service.listForSeller(encodeId('TR', SELLER), cursor, { rating: 4 });
    expect(page.items).toHaveLength(20);
    expect(page.items[0]).toMatchObject({ author: 'A*** Y***', listingTitle: 'Siyah deri bot' });
    expect(page.nextCursor).toBe(encodeId('TR', rows[19]!.id));
    expect(t.db.review.findMany.mock.calls[0]?.[0]).toMatchObject({
      where: { sellerId: SELLER, status: 'PUBLISHED', rating: 4 },
      cursor: { id: REVIEW },
      skip: 1,
    });
    // Şerit yalnızca ilk sayfada; ilan verilmediyse ürün puanı yok.
    expect(t.db.reviewPhoto.findMany).not.toHaveBeenCalled();
    expect(page).toMatchObject({ gallery: [], product: null });
  });

  it('fotoğraflı süzgeç, ürünün puanı ve alıcı fotoğrafları', async () => {
    t.db.review.count.mockResolvedValueOnce(2);
    t.db.reviewPhoto.findMany.mockResolvedValueOnce([photoRow('p1'), photoRow('p2')]);
    const page = await t.service.listForSeller(encodeId('TR', SELLER), undefined, {
      photos: true,
      listing: OTHER,
    });
    expect(page).toMatchObject({
      gallery: [{ id: 'p1' }, { id: 'p2' }],
      photoCount: 2,
      product: { average: 4.7, count: 3 },
    });
    const scope = { sellerId: SELLER, status: 'PUBLISHED', order: { listingId: OTHER } };
    expect(t.db.review.findMany.mock.calls[0]?.[0]).toMatchObject({
      where: { ...scope, photos: { some: {} } },
    });
    expect(t.db.reviewPhoto.findMany.mock.calls[0]?.[0]).toMatchObject({
      where: { review: scope },
      take: 12,
    });
    t.db.review.aggregate.mockResolvedValueOnce({ _avg: { rating: null }, _count: { _all: 0 } });
    expect(
      await t.service.listForSeller(encodeId('TR', SELLER), undefined, { listing: OTHER }),
    ).toMatchObject({ product: { average: null, count: 0 } });
    expect(
      await code(t.service.listForSeller(encodeId('TR', SELLER), undefined, { listing: 'bozuk' })),
    ).toEqual(['common.errors.notFound', 404]);
  });

  it('boş sayfa; geçersiz imleç yok sayılır', async () => {
    const page = await t.service.listForSeller(encodeId('TR', SELLER), encodeId('BG', REVIEW));
    expect(page).toMatchObject({ items: [], nextCursor: null });
    expect(t.db.review.findMany.mock.calls[0]?.[0]).not.toHaveProperty('cursor');
  });

  it('bilinmeyen veya kapalı satıcı 404', async () => {
    expect(await code(t.service.listForSeller('bozuk', undefined))).toEqual([
      'common.errors.notFound',
      404,
    ]);
    t.db.user.findUnique.mockResolvedValueOnce({ status: 'SUSPENDED' });
    expect(await code(t.service.listForSeller(encodeId('TR', SELLER), undefined))).toEqual([
      'common.errors.notFound',
      404,
    ]);
    t.db.user.findUnique.mockResolvedValueOnce(null);
    expect(await code(t.service.listForSeller(encodeId('TR', SELLER), undefined))).toEqual([
      'common.errors.notFound',
      404,
    ]);
  });
});

describe('moderasyon', () => {
  const staff = auth(OTHER, 'BG');

  it('kuyruk: taraf adları, şikâyetler, sonraki sayfa', async () => {
    const rows = Array.from({ length: 21 }, () => ({
      ...reviewRow({ status: 'PENDING', flags: ['WEAPONS'] }),
      order: { listingTitle: 'Siyah deri bot' },
      reports: [{ reason: 'OFFENSIVE', note: null, createdAt: now }],
    }));
    t.db.review.findMany.mockResolvedValueOnce(rows);
    const queue = await t.service.queue('TR', 0);
    expect(queue.items).toHaveLength(20);
    expect(queue.nextPage).toBe(1);
    expect(queue.items[0]).toMatchObject({
      flags: ['WEAPONS'],
      seller: { name: 'Deri Dünyası' },
      buyer: { name: 'Ayşe Yılmaz' },
      reports: [{ reason: 'OFFENSIVE' }],
    });
    t.db.review.findMany.mockResolvedValueOnce([]);
    expect(await t.service.queue('TR', 1)).toEqual({ items: [], nextPage: null });
  });

  it('bekleyeni yayınlar: satıcıya bildirim, denetim kaydı', async () => {
    t.state.review = reviewRow({ status: 'PENDING' });
    const result = await t.service.decide('TR', reviewId, 'PUBLISH', undefined, staff, META, now);
    expect(result).toEqual({ status: 'PUBLISHED', reply: null });
    expect(t.sent()).toEqual([['reviewReceived', SELLER]]);
    expect(t.audit.record).toHaveBeenCalledWith(
      t.db,
      'TR',
      expect.objectContaining({
        action: 'review.moderated',
        metadata: { decision: 'PUBLISH', from: 'PENDING', reports: 0, actorMarket: 'BG' },
      }),
    );
    expect(t.db.reviewReport.updateMany.mock.calls[0]?.[0]).toMatchObject({
      data: { status: 'DISMISSED' },
    });
  });

  it('gizler ve yanıtı kaldırır; şikâyetler işleme alınır, yazara gerekçe gider', async () => {
    t.state.review = reviewRow({ reply: 'Yalan' });
    t.db.reviewReport.count.mockResolvedValue(1);
    expect(
      await code(t.service.decide('TR', reviewId, 'HIDE', ' Hakaret ', auth(OTHER), META, now)),
    ).toEqual(['common.errors.validation', 400]);
    expect(t.db.review.update).not.toHaveBeenCalled();
    const hidden = await t.service.decide(
      'TR',
      reviewId,
      'HIDE',
      ' Satıcıya  hakaret içeriyor ',
      auth(OTHER),
      META,
      now,
    );
    expect(hidden.status).toBe('HIDDEN');
    expect(t.db.review.update.mock.calls[0]?.[0]).toMatchObject({
      data: { status: 'HIDDEN', moderationNote: 'Satıcıya hakaret içeriyor' },
    });
    expect(t.sent()).toEqual([['reviewHidden', BUYER]]);
    const [, input] = t.notifications.notifySafely.mock.calls[0] as unknown as [
      unknown,
      { data: Record<string, unknown> },
    ];
    expect(input.data).toMatchObject({
      listingTitle: 'Siyah deri bot',
      note: 'Satıcıya hakaret içeriyor',
    });
    expect(t.db.reviewReport.updateMany.mock.calls[0]?.[0]).toMatchObject({
      data: { status: 'ACTIONED' },
    });
    t.state.review = reviewRow({ reply: 'Yalan' });
    const removed = await t.service.decide(
      'TR',
      reviewId,
      'REMOVE_REPLY',
      undefined,
      staff,
      META,
      now,
    );
    expect(removed).toEqual({ status: 'PUBLISHED', reply: null });
    // Yanıtı kaldırmak yorum yazarına yeni bildirim göndermez.
    expect(t.sent()).toEqual([['reviewHidden', BUYER]]);
  });

  it('yapılacak iş yoksa 409; başka market 404', async () => {
    t.state.review = reviewRow();
    expect(
      await code(t.service.decide('TR', reviewId, 'REMOVE_REPLY', undefined, staff, META, now)),
    ).toEqual(['review.errors.noReply', 409]);
    expect(
      await code(t.service.decide('TR', reviewId, 'PUBLISH', undefined, staff, META, now)),
    ).toEqual(['review.errors.nothingToReview', 409]);
    expect(
      await code(t.service.decide('BG', reviewId, 'HIDE', undefined, staff, META, now)),
    ).toEqual(['common.errors.notFound', 404]);
  });
});
