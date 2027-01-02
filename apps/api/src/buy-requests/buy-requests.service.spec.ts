import { getMarketConfig } from '@argus/config';
import { encodeId } from '@argus/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import { compileRules } from '../moderation/scanner.js';
import { BUY_REQUESTS_PAGE, BuyRequestsService, stateOf } from './buy-requests.service.js';

const BUYER = '0190a000-0000-7000-8000-000000000001';
const SELLER = '0190a000-0000-7000-8000-000000000002';
const REQUEST = '0190a000-0000-7000-8000-000000000003';
const LISTING = '0190a000-0000-7000-8000-000000000004';
const CATEGORY = '0190a000-0000-7000-8000-000000000005';
const PLACE = '0190a000-0000-7000-8000-000000000006';
const now = new Date('2027-04-06T10:00:00Z');
const later = new Date('2027-05-06T10:00:00Z');
const publicId = encodeId('TR', REQUEST);
const config = getMarketConfig('TR').buyRequests;
const auth = (userId: string, market: 'TR' | 'BG' = 'TR'): AuthUser =>
  ({ userId, market, publicId: encodeId(market, userId), sessionId: 's' }) as AuthUser;

const row = (patch: Record<string, unknown> = {}) => ({
  id: REQUEST,
  buyerId: BUYER,
  categoryId: CATEGORY,
  placeId: null as string | null,
  title: 'iPhone 13',
  description: 'Kutulu olsun.',
  locale: 'tr',
  budgetMinor: 2_800_000n as bigint | null,
  currency: 'TRY',
  status: 'ACTIVE',
  moderationNote: null as string | null,
  createdAt: now,
  expiresAt: later,
  _count: { offers: 2 },
  ...patch,
});

function setup() {
  const state = {
    request: row() as Record<string, unknown> | null,
    page: [row()] as unknown[],
    buyerStatus: 'ACTIVE',
    kycLevel: 1,
    /** Sıra: yayında olan, bugün yazılan (yeni ilanda) ya da bugünkü öneri. */
    counts: [] as number[],
    offered: [] as { listingId: string }[],
    listing: {
      id: LISTING,
      title: 'iPhone 13 kutulu',
      sellerId: SELLER,
      status: 'ACTIVE',
      categoryId: CATEGORY,
    } as Record<string, unknown> | null,
    leaf: true,
    subtree: [CATEGORY] as string[] | null,
    place: { level: 1 } as { level: number } | undefined,
    blocked: { byA: false, byB: false },
  };
  const next = async () => state.counts.shift() ?? 0;
  const db = {
    buyRequest: {
      count: vi.fn(next),
      findMany: vi.fn(async (_args?: unknown) => state.page),
      findUnique: vi.fn(async () => state.request),
      create: vi.fn(async (_args: { data: Record<string, unknown> }) => ({ id: REQUEST })),
      updateMany: vi.fn(async (_args?: unknown) => ({ count: 1 })),
    },
    buyRequestOffer: {
      count: vi.fn(next),
      findMany: vi.fn(async (_args?: unknown): Promise<unknown[]> => state.offered),
      create: vi.fn(async (_args?: unknown) => ({})),
      deleteMany: vi.fn(async (_args?: unknown) => ({ count: 1 })),
    },
    listing: {
      findUnique: vi.fn(async () => state.listing),
      findMany: vi.fn(async () => [state.listing]),
    },
    user: {
      findUnique: vi.fn(async () => ({ status: state.buyerStatus, kycLevel: state.kycLevel })),
    },
    profile: { findUnique: vi.fn(async () => ({ displayName: 'Ayşe Yılmaz' })) },
    $queryRaw: vi.fn(async (): Promise<unknown[]> => [{ root: 'kok', count: 1 }]),
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(db)),
  };
  const catalog = {
    subtree: vi.fn(async () => state.subtree),
    listingCategory: vi.fn(async (_market: string, _locale: string, id: string) => {
      if (id !== CATEGORY) throw new AppException('common.errors.notFound', 404);
      return { id, leaf: state.leaf, path: [{ id, key: 'phones', name: 'Telefon', slug: 't' }] };
    }),
  };
  const places = {
    find: vi.fn(async () => state.place),
    shortName: vi.fn(async () => ['İstanbul']),
  };
  const listings = {
    cards: vi.fn(async (_m: string, _l: string, rows: readonly { id: string }[]) =>
      rows.map(({ id }) => ({ id })),
    ),
  };
  const rules = {
    ruleSet: vi.fn(async () =>
      compileRules([
        {
          id: 'r1',
          term: 'replika',
          locale: null,
          wholeWord: false,
          action: 'REVIEW',
          reason: 'DRUGS',
        } as const,
      ]),
    ),
  };
  const blocks = { between: vi.fn(async () => state.blocked) };
  const notifications = { notifySafely: vi.fn(async (..._args: unknown[]) => undefined) };
  const service = new BuyRequestsService(
    { db: () => db } as never,
    catalog as never,
    places as never,
    listings as never,
    rules as never,
    blocks as never,
    notifications as never,
  );
  return { service, state, db, notifications };
}

let t: ReturnType<typeof setup>;
beforeEach(() => {
  t = setup();
});
const input = { categoryId: CATEGORY, title: '  iPhone   13 ', description: 'Kutulu olsun.' };

describe('Alım ilanı listesi', () => {
  it('kart: bütçe, öneri sayısı, kategori yolu; kök sayıları', async () => {
    t.state.counts = [1];
    const page = await t.service.list('TR', 'tr', undefined, 0, now);
    expect(page).toMatchObject({ enabled: true, total: 1, roots: { kok: 1 }, nextPage: null });
    expect(page.items[0]).toEqual({
      id: publicId,
      title: 'iPhone 13',
      locale: 'tr',
      category: [{ id: CATEGORY, key: 'phones', name: 'Telefon', slug: 't' }],
      place: [],
      budget: { amountMinor: 2_800_000, currency: 'TRY' },
      state: 'ACTIVE',
      offerCount: 2,
      createdAt: now.toISOString(),
      expiresAt: later.toISOString(),
    });
  });

  it('dolu sayfada sonraki sayfa; kapanan kategori ve teklife açık bütçe null', async () => {
    t.state.page = Array.from({ length: BUY_REQUESTS_PAGE + 1 }, () =>
      row({ categoryId: LISTING, budgetMinor: null, placeId: PLACE }),
    );
    const page = await t.service.list('TR', 'tr', CATEGORY, 1, now);
    expect(page.items).toHaveLength(BUY_REQUESTS_PAGE);
    expect(page.nextPage).toBe(2);
    expect(page.items[0]).toMatchObject({ category: null, budget: null, place: ['İstanbul'] });
    expect(t.db.buyRequest.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ categoryId: { in: [CATEGORY] } }),
        skip: BUY_REQUESTS_PAGE,
      }),
    );
  });

  it('bilinmeyen kategori 404', async () => {
    t.state.subtree = null;
    await expect(t.service.list('TR', 'tr', 'x')).rejects.toMatchObject({ status: 404 });
  });
});

describe('Alım ilanı ayrıntısı', () => {
  it('ad maskelenir, öneriler ilan kartıdır', async () => {
    t.db.buyRequestOffer.findMany.mockResolvedValueOnce([{ listing: { id: LISTING } }]);
    await expect(t.service.one('TR', 'tr', publicId, now)).resolves.toMatchObject({
      author: 'A*** Y***',
      description: 'Kutulu olsun.',
      offers: [{ id: LISTING }],
    });
  });

  it('gizlenen, sahibi kapatılan, başka marketin ve bozuk kimlik 404', async () => {
    const missing = (id: string = publicId) =>
      expect(t.service.one('TR', 'tr', id, now)).rejects.toMatchObject({ status: 404 });
    await missing('bozuk');
    await missing(encodeId('BG', REQUEST));
    t.state.buyerStatus = 'BANNED';
    await missing();
    t.state.buyerStatus = 'ACTIVE';
    t.state.request = row({ status: 'HIDDEN' });
    await missing();
    t.state.request = null;
    await missing();
  });

  it('süresi dolan ayrı durumdur', () => {
    const request = { status: 'ACTIVE' as const, expiresAt: now };
    expect(stateOf(request, now)).toBe('EXPIRED');
    expect(stateOf({ ...request, expiresAt: later }, now)).toBe('ACTIVE');
    expect(stateOf({ ...request, status: 'CLOSED' }, now)).toBe('CLOSED');
  });
});

describe('Yeni alım ilanı', () => {
  it('metin toplanır, süre ayardan gelir', async () => {
    const result = await t.service.create(
      auth(BUYER),
      'tr',
      { ...input, budgetMinor: 2_800_000, placeId: PLACE },
      now,
    );
    expect(result).toEqual({ id: publicId });
    expect(t.db.buyRequest.create.mock.calls[0]![0].data).toMatchObject({
      buyerId: BUYER,
      title: 'iPhone 13',
      budgetMinor: 2_800_000n,
      placeId: PLACE,
      currency: 'TRY',
      expiresAt: new Date(now.getTime() + config.days * 86_400_000),
    });
  });

  it('üst kategori, ilçe, sınır dışı metin ve bütçe reddedilir', async () => {
    const refuse = async (patch: object, field: string) =>
      expect(
        t.service.create(auth(BUYER), 'tr', { ...input, ...patch }, now),
      ).rejects.toMatchObject({ status: 400, details: { fields: [{ field }] } });
    await refuse({ title: '   ' }, 'title');
    await refuse({ title: 'a'.repeat(config.titleMax + 1) }, 'title');
    await refuse({ description: 'a'.repeat(config.descriptionMax + 1) }, 'description');
    await refuse({ budgetMinor: Number.MAX_SAFE_INTEGER }, 'budgetMinor');
    t.state.place = { level: 2 };
    await refuse({ placeId: PLACE }, 'placeId');
    t.state.leaf = false;
    await refuse({}, 'categoryId');
    expect(t.db.buyRequest.create).not.toHaveBeenCalled();
  });

  it('iletişim bilgisi ve şüpheli ifade yayınlanmaz', async () => {
    const create = (patch: object) =>
      t.service.create(auth(BUYER), 'tr', { ...input, ...patch }, now);
    await expect(create({ description: 'Ara: 0532 123 45 67' })).rejects.toMatchObject({
      key: 'buyRequest.errors.contactInfo',
    });
    await expect(create({ title: 'Replika saat' })).rejects.toMatchObject({
      key: 'buyRequest.errors.prohibited',
    });
  });

  it('telefon doğrulaması ve sınırlar', async () => {
    const create = () => t.service.create(auth(BUYER), 'tr', input, now);
    t.state.counts = [config.maxActive, 0];
    await expect(create()).rejects.toMatchObject({ status: 409 });
    t.state.counts = [0, config.perDay];
    await expect(create()).rejects.toMatchObject({ status: 429 });
    t.state.kycLevel = 0;
    await expect(create()).rejects.toMatchObject({
      key: 'buyRequest.errors.phoneRequired',
    });
  });
});

describe('Yenileme', () => {
  const expired = () => row({ expiresAt: now });
  const renew = (who = BUYER) => t.service.renew(auth(who), 'tr', publicId, now);

  it('süresi dolan aynı metinle baştan yayınlanır', async () => {
    t.state.request = expired();
    await renew();
    expect(t.db.buyRequest.updateMany).toHaveBeenCalledWith({
      where: { id: REQUEST, status: 'ACTIVE', expiresAt: { lte: now } },
      data: { createdAt: now, expiresAt: new Date(now.getTime() + config.days * 86_400_000) },
    });
  });

  it('yalnızca sahibi, yalnızca süresi dolunca; sınırlar ve güncel kurallar geçerlidir', async () => {
    await expect(renew()).rejects.toMatchObject({ key: 'buyRequest.errors.notExpired' });
    t.state.request = { ...expired(), status: 'CLOSED' };
    await expect(renew()).rejects.toMatchObject({ key: 'buyRequest.errors.notExpired' });
    t.state.request = expired();
    await expect(renew(SELLER)).rejects.toMatchObject({ status: 404 });
    t.state.counts = [0, config.perDay];
    await expect(renew()).rejects.toMatchObject({ status: 429 });
    t.state.request = { ...expired(), title: 'Replika saat' };
    await expect(renew()).rejects.toMatchObject({ key: 'buyRequest.errors.prohibited' });
    t.state.request = expired();
    t.state.leaf = false;
    await expect(renew()).rejects.toMatchObject({ status: 400 });
    expect(t.db.buyRequest.updateMany).not.toHaveBeenCalled();
  });
});

describe('Sahibi', () => {
  it('yalnızca kendi alım ilanını kapatır', async () => {
    await t.service.close(auth(BUYER), publicId, now);
    expect(t.db.buyRequest.updateMany).toHaveBeenCalledWith({
      where: { id: REQUEST, status: 'ACTIVE' },
      data: { status: 'CLOSED', closedAt: now },
    });
    await expect(t.service.close(auth(SELLER), publicId, now)).rejects.toMatchObject({
      status: 404,
    });
  });

  it('listesinde gerekçe yalnızca gizlenende', async () => {
    t.state.page = [
      row({ status: 'HIDDEN', moderationNote: 'Yasaklı ürün' }),
      row({ id: LISTING, moderationNote: 'Şikâyet yersiz' }),
    ];
    const { items } = await t.service.mine(auth(BUYER), 'tr', now);
    expect(items.map(({ state, note }) => [state, note])).toEqual([
      ['HIDDEN', 'Yasaklı ürün'],
      ['ACTIVE', null],
    ]);
  });
});

describe('Öneri', () => {
  const offer = (userId = SELLER) => t.service.offer(auth(userId), publicId, LISTING, now);

  it('ilk öneri alıcıya bildirilir, aynı satıcının sonrakileri bildirilmez', async () => {
    await offer();
    expect(t.db.buyRequestOffer.create).toHaveBeenCalledWith({
      data: { requestId: REQUEST, listingId: LISTING, createdAt: now },
    });
    expect(t.notifications.notifySafely).toHaveBeenCalledWith(
      { market: 'TR', userId: BUYER },
      expect.objectContaining({
        type: 'buyRequestOffer',
        data: { requestId: publicId, requestTitle: 'iPhone 13', listingTitle: 'iPhone 13 kutulu' },
      }),
    );
    t.state.offered = [{ listingId: 'baska' }];
    await offer();
    expect(t.db.buyRequestOffer.create).toHaveBeenCalledTimes(2);
    // Zaten önerilmiş ilan sessizce geçer.
    t.state.offered = [{ listingId: LISTING }];
    await offer();
    expect(t.db.buyRequestOffer.create).toHaveBeenCalledTimes(2);
    expect(t.notifications.notifySafely).toHaveBeenCalledTimes(1);
  });

  it('kendi alım ilanı, başka kategori, başkasının ilanı ve engel', async () => {
    await expect(offer(BUYER)).rejects.toMatchObject({
      key: 'buyRequest.errors.ownRequest',
    });
    t.state.blocked = { byA: false, byB: true };
    await expect(offer()).rejects.toMatchObject({ key: 'buyRequest.errors.blocked' });
    t.state.listing = { ...t.state.listing, categoryId: PLACE };
    await expect(offer()).rejects.toMatchObject({
      key: 'buyRequest.errors.otherCategory',
    });
    t.state.listing = { ...t.state.listing, sellerId: BUYER };
    await expect(offer()).rejects.toMatchObject({ status: 404 });
    await expect(t.service.offer(auth(SELLER), publicId, 'bozuk', now)).rejects.toMatchObject({
      status: 404,
    });
  });

  it('süresi dolan alım ilanı ve sınırlar', async () => {
    t.state.offered = Array.from({ length: config.offersPerRequest }, (_, i) => ({
      listingId: String(i),
    }));
    await expect(offer()).rejects.toMatchObject({ status: 409 });
    t.state.offered = [];
    t.state.counts = [config.offersPerDay];
    await expect(offer()).rejects.toMatchObject({ status: 429 });
    t.state.request = row({ expiresAt: now });
    await expect(offer()).rejects.toMatchObject({ key: 'buyRequest.errors.notActive' });
  });

  it('ziyaretçi: sahibine liste gitmez, satıcının önerdiği işaretlidir', async () => {
    await expect(t.service.viewer(auth(BUYER), 'tr', publicId, now)).resolves.toEqual({
      mine: true,
      listings: [],
    });
    t.state.offered = [{ listingId: LISTING }];
    await expect(t.service.viewer(auth(SELLER), 'tr', publicId, now)).resolves.toEqual({
      mine: false,
      listings: [{ id: LISTING, offered: true }],
    });
  });

  it('geri alma yalnızca kendi ilanını siler', async () => {
    await t.service.withdraw(auth(SELLER), publicId, LISTING);
    expect(t.db.buyRequestOffer.deleteMany).toHaveBeenCalledWith({
      where: { requestId: REQUEST, listingId: LISTING, listing: { sellerId: SELLER } },
    });
    await expect(t.service.withdraw(auth(SELLER), publicId, 'bozuk')).rejects.toMatchObject({
      status: 404,
    });
  });
});
