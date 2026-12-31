import { encodeId } from '@argus/types';
import { authFor, OTHER_ID, rejection, USER_ID } from '../../test/kyc-helpers.js';
import { testEnv } from '../test-env.js';
import {
  FavoriteOffersController,
  ListingFavoriteOfferController,
} from './favorite-offers.controller.js';
import { FavoriteOffersQueue } from './favorite-offers.queue.js';
import { FavoriteOffersService, RECIPIENT_BATCH } from './favorite-offers.service.js';

const LISTING = '0193a5b2-7c1e-7f00-8a00-000000000001';
const OFFER = '0193a5b2-7c1e-7f00-8a00-000000000002';
const CHAT = '0193a5b2-7c1e-7f00-8a00-000000000003';
const DEAL = '0193a5b2-7c1e-7f00-8a00-000000000004';
const now = new Date('2027-04-03T10:00:00Z');
const hours = (n: number) => new Date(now.getTime() + n * 3_600_000);
const me = authFor('TR');

const listingRow = (patch: Record<string, unknown> = {}) => ({
  id: LISTING,
  title: 'Siyah deri bot',
  sellerId: USER_ID,
  categoryId: 'c1',
  status: 'ACTIVE',
  stock: null as number | null,
  priceMinor: 100_000n as bigint | null,
  currency: 'TRY',
  delivery: ['SHIPPING'],
  depositMinor: null,
  safePayment: true,
  ...patch,
});
const offerRow = (patch: Record<string, unknown> = {}) => ({
  id: OFFER,
  listingId: LISTING,
  amountMinor: 90_000n,
  currency: 'TRY',
  recipients: 3,
  expiresAt: hours(20),
  cancelledAt: null as Date | null,
  createdAt: hours(-4),
  ...patch,
});
/** Alıcının gözünden: ilan başkasının, favoride ve teklif öncesinde eklenmiş. */
const liveRow = (patch: Record<string, unknown> = {}, listing: Record<string, unknown> = {}) => ({
  ...offerRow(),
  listing: {
    ...listingRow({ sellerId: OTHER_ID }),
    favorites: [{ createdAt: hours(-48) }],
    ...listing,
  },
  offers: [] as { id: string; conversationId: string }[],
  ...patch,
});

function setup() {
  const state = {
    listing: listingRow() as ReturnType<typeof listingRow> | null,
    last: null as ReturnType<typeof offerRow> | null,
    history: [] as unknown[],
    live: [liveRow()],
    audience: 3,
    changes: [] as unknown[],
    claimed: 1,
    pages: [] as { id: string; userId: string }[][],
    orders: [] as { offerId: string }[],
    blockRows: [] as { blockerId: string; blockedId: string }[],
    restriction: null as unknown,
    blocked: { byA: false, byB: false },
  };
  const db = {
    $queryRaw: vi.fn(async () => []),
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(db)),
    listing: {
      findFirst: vi.fn(async () => state.listing),
      findUniqueOrThrow: vi.fn(async () => state.listing),
    },
    listingPriceChange: { findMany: vi.fn(async () => state.changes) },
    favorite: {
      count: vi.fn(async () => state.audience),
      findMany: vi.fn(async (_args?: unknown) => state.pages.shift() ?? []),
    },
    favoriteOffer: {
      findFirst: vi.fn(async () => state.last),
      findUnique: vi.fn(async () => ({ ...offerRow(), listing: { sellerId: OTHER_ID } })),
      findUniqueOrThrow: vi.fn(async () => ({
        ...offerRow(),
        listing: { id: LISTING, title: 'Siyah deri bot', sellerId: OTHER_ID },
      })),
      findMany: vi.fn(async (args: { where: { cancelledAt?: null } }) =>
        'cancelledAt' in args.where ? state.live : state.history,
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => offerRow(data)),
      updateMany: vi.fn(async (_args?: unknown) => ({ count: state.claimed })),
    },
    conversation: { upsert: vi.fn(async () => ({ id: CHAT, sellerId: OTHER_ID })) },
    offer: {
      updateMany: vi.fn(async (_args?: unknown) => ({ count: 0 })),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: DEAL, ...data })),
    },
    message: { create: vi.fn(async ({ data }: { data: object }) => ({ id: 'm1', ...data })) },
    order: { findMany: vi.fn(async () => state.orders) },
    userBlock: { findMany: vi.fn(async () => state.blockRows) },
  };
  const conversations = {
    assertCanSend: vi.fn(async () => state.restriction),
    append: vi.fn(async (_located: unknown, input: object) => ({ id: 'm2', ...input })),
    publishMessage: vi.fn(async (..._args: unknown[]) => undefined),
  };
  const notifications = { notifySafely: vi.fn(async (..._args: unknown[]) => undefined) };
  const catalog = { categoryKeys: vi.fn(async () => ['fashion']) };
  const service = new FavoriteOffersService(
    { db: () => db } as never,
    catalog as never,
    conversations as never,
    { between: vi.fn(async () => state.blocked) } as never,
    notifications as never,
  );
  return { state, db, conversations, notifications, catalog, service };
}

let t: ReturnType<typeof setup>;
beforeEach(() => {
  t = setup();
});

describe('satıcı', () => {
  it('ekran: kişi sayısı, fiyat aralığı, bekleme süresi ve geçmiş', async () => {
    const row = (patch: Record<string, unknown>) => ({
      ...offerRow(patch),
      _count: { offers: 1 },
    });
    t.state.history = [
      row({}),
      row({ cancelledAt: hours(-3) }),
      row({ expiresAt: hours(-1), createdAt: hours(-100) }),
    ];
    const view = await t.service.options(me, LISTING, now);
    expect(view).toMatchObject({
      enabled: true,
      active: true,
      audience: 3,
      price: { amountMinor: 100_000, currency: 'TRY' },
      bounds: { min: 50_000, max: 95_000 },
      nextAt: hours(68).toISOString(),
    });
    expect(view.offers.map((offer) => offer.status)).toEqual(['LIVE', 'CANCELLED', 'EXPIRED']);
    expect(view.offers[0]).toMatchObject({ recipients: 3, accepted: 1 });
  });

  it('fiyatsız ilanda aralık yok; başkasının ilanı ve bozuk kimlik 404', async () => {
    t.state.listing = listingRow({ priceMinor: null });
    expect(await t.service.options(me, LISTING, now)).toMatchObject({
      active: false,
      price: null,
      bounds: null,
      nextAt: null,
    });
    t.state.listing = null;
    expect((await rejection(t.service.options(me, LISTING, now))).key).toBe(
      'listing.errors.notFound',
    );
    expect((await rejection(t.service.options(me, 'x', now))).key).toBe('listing.errors.notFound');
  });

  it('teklif verir: süre, tutar ve alıcı sayısı kaydedilir', async () => {
    const result = await t.service.create(me, LISTING, 90_000, now);
    expect(result).toEqual({ id: OFFER, recipients: 3, expiresAt: hours(24).toISOString() });
    expect(t.db.favoriteOffer.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ amountMinor: 90_000n, currency: 'TRY', recipients: 3 }),
    });
  });

  it('aralık, bekleme, favorisiz ilan, yayında olmayan ilan ve kısıtlı hesap reddedilir', async () => {
    const key = async (amount = 90_000) =>
      (await rejection(t.service.create(me, LISTING, amount, now))).key;
    expect(await key(96_000)).toBe('common.errors.validation');
    expect(await key(49_000)).toBe('common.errors.validation');
    // Fiyat dün 80.000'den yükseltildi: 90.000 gerçek indirim değil.
    t.state.changes = [{ oldPriceMinor: 80_000n, newPriceMinor: 100_000n }];
    expect(await key()).toBe('common.errors.validation');
    t.state.changes = [];
    t.state.audience = 0;
    expect(await key()).toBe('listing.favoriteOffer.errors.noAudience');
    t.state.audience = 3;
    t.state.last = offerRow();
    expect(await key()).toBe('listing.favoriteOffer.errors.tooSoon');
    t.state.last = offerRow({ createdAt: hours(-73) });
    await expect(t.service.create(me, LISTING, 90_000, now)).resolves.toBeDefined();
    t.state.listing = listingRow({ status: 'SOLD' });
    expect(await key()).toBe('listing.favoriteOffer.errors.notActive');
    t.state.listing = listingRow({ priceMinor: 1n });
    expect(await key(1)).toBe('listing.favoriteOffer.errors.priceTooLow');
    t.state.restriction = { restrictedUntil: null };
    expect(await key()).toBe('messaging.errors.restricted');
  });

  it('süren teklifi durdurur', async () => {
    await t.service.cancel(me, LISTING, now);
    expect(t.db.favoriteOffer.updateMany).toHaveBeenCalledWith({
      where: { listingId: LISTING, cancelledAt: null, expiresAt: { gt: now } },
      data: { cancelledAt: now },
    });
  });
});

describe('bildirim', () => {
  it('sayfa sayfa gönderir; engelleneni atlar', async () => {
    const page = Array.from({ length: RECIPIENT_BATCH }, (_, i) => ({
      id: `f${i}`,
      userId: `u${i}`,
    }));
    t.state.pages = [page, [{ id: 'last', userId: 'u-last' }]];
    t.state.blockRows = [
      { blockerId: OTHER_ID, blockedId: 'u1' },
      { blockerId: 'u2', blockedId: OTHER_ID },
    ];
    expect(await t.service.deliver('TR', OFFER, now)).toBe(RECIPIENT_BATCH - 1);
    expect(t.db.favorite.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ cursor: { id: `f${RECIPIENT_BATCH - 1}` }, skip: 1 }),
    );
    const [to, message] = t.notifications.notifySafely.mock.calls[0]!;
    expect(to).toEqual({ market: 'TR', userId: 'u0' });
    expect(message).toEqual({
      type: 'favoriteOffer',
      data: {
        listing: `siyah-deri-bot-${LISTING}`,
        listingTitle: 'Siyah deri bot',
        amount: { amountMinor: 90_000, currency: 'TRY' },
        hours: 24,
      },
    });
    const told = t.notifications.notifySafely.mock.calls.map(
      ([party]) => (party as { userId: string }).userId,
    );
    expect(told).not.toContain('u1');
    expect(told).not.toContain('u2');
  });

  it('ikinci kez çalışan iş kimseye bildirim göndermez', async () => {
    t.state.claimed = 0;
    expect(await t.service.deliver('TR', OFFER, now)).toBe(0);
    expect(t.notifications.notifySafely).not.toHaveBeenCalled();
  });
});

describe('alıcı', () => {
  const live = async () => (await t.service.live(me, [LISTING], now)).get(LISTING);

  it('teklif öncesi favorileyen görür; ödenebilir ilan işaretlenir', async () => {
    expect(await live()).toEqual({
      id: OFFER,
      listingId: LISTING,
      amount: { amountMinor: 90_000, currency: 'TRY' },
      expiresAt: hours(20).toISOString(),
      payable: true,
      accepted: null,
    });
    expect((await t.service.live(me, ['x'], now)).size).toBe(0);
  });

  it('sonradan favorileyen, engelli, ucuzlamış veya stoğu bitmiş ilanda görünmez', async () => {
    for (const row of [
      liveRow({}, { favorites: [] }),
      liveRow({}, { favorites: [{ createdAt: hours(-1) }] }),
      liveRow({}, { priceMinor: 90_000n }),
      liveRow({}, { stock: 0 }),
    ]) {
      t.state.live = [row];
      expect(await live()).toBeUndefined();
    }
    t.state.live = [liveRow()];
    t.state.blocked = { byA: false, byB: true };
    expect(await live()).toBeUndefined();
  });

  it('kabul edilen fiyatın bağlantıları; siparişe dönüşen fiyat gösterilmez', async () => {
    t.state.live = [liveRow({ offers: [{ id: DEAL, conversationId: CHAT }] })];
    expect((await live())?.accepted).toEqual({
      conversationId: encodeId('TR', CHAT),
      checkoutOfferId: encodeId('TR', DEAL),
    });
    t.state.orders = [{ offerId: DEAL }];
    expect(await live()).toBeUndefined();
  });

  it('kapora kategorisinde ödeme bağlantısı yok', async () => {
    t.catalog.categoryKeys.mockResolvedValue(['vehicles', 'vehicles.cars']);
    expect((await live())?.payable).toBe(false);
    const accepted = await t.service.accept(me, OFFER, now);
    expect(accepted).toEqual({ conversationId: encodeId('TR', CHAT), checkoutOfferId: null });
  });

  it('kabul: sohbet, kabul edilmiş teklif, satıcıya tek bildirim', async () => {
    const result = await t.service.accept(me, OFFER, now);
    expect(result).toEqual({
      conversationId: encodeId('TR', CHAT),
      checkoutOfferId: encodeId('TR', DEAL),
    });
    expect(t.db.offer.updateMany).toHaveBeenCalledWith({
      where: { conversationId: CHAT, status: 'PENDING' },
      data: { status: 'COUNTERED', respondedAt: now },
    });
    expect(t.db.offer.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        side: 'SELLER',
        status: 'ACCEPTED',
        amountMinor: 90_000n,
        favoriteOfferId: OFFER,
      }),
    });
    const [card, notice] = t.conversations.publishMessage.mock.calls;
    expect(card![1]).toMatchObject({ kind: 'OFFER', offer: { id: DEAL } });
    expect(card![2]).toEqual({ notify: false });
    expect(notice![1]).toMatchObject({ kind: 'SYSTEM', systemCode: 'favoriteOfferAccepted' });
    expect(notice![2]).toBeUndefined();
  });

  it('daha önce kabul edildiyse yeni teklif yazılmaz', async () => {
    t.state.live = [liveRow({ offers: [{ id: DEAL, conversationId: CHAT }] })];
    expect((await t.service.accept(me, OFFER, now)).checkoutOfferId).toBe(encodeId('TR', DEAL));
    expect(t.db.offer.create).not.toHaveBeenCalled();
  });

  it('aynı anda iki tıklama aynı sonucu döner; başka hata yükselir', async () => {
    t.db.offer.create.mockImplementationOnce(async () => {
      t.state.live = [liveRow({ offers: [{ id: DEAL, conversationId: CHAT }] })];
      throw Object.assign(new Error('unique'), { code: 'P2002' });
    });
    expect((await t.service.accept(me, OFFER, now)).checkoutOfferId).toBe(encodeId('TR', DEAL));

    t.state.live = [liveRow()];
    t.db.offer.create.mockRejectedValueOnce(Object.assign(new Error('unique'), { code: 'P2002' }));
    expect((await rejection(t.service.accept(me, OFFER, now))).key).toBe(
      'listing.favoriteOffer.errors.gone',
    );
    t.db.offer.create.mockRejectedValueOnce(new Error('db down'));
    await expect(t.service.accept(me, OFFER, now)).rejects.toThrow('db down');
  });

  it('süresi dolmuş, bilinmeyen teklif ve kısıtlı hesap reddedilir', async () => {
    t.state.restriction = { restrictedUntil: null };
    expect((await rejection(t.service.accept(me, OFFER, now))).key).toBe(
      'messaging.errors.restricted',
    );
    t.state.live = [];
    const gone = 'listing.favoriteOffer.errors.gone';
    expect((await rejection(t.service.accept(me, OFFER, now))).key).toBe(gone);
    t.db.favoriteOffer.findUnique.mockResolvedValueOnce(null as never);
    expect((await rejection(t.service.accept(me, OFFER, now))).key).toBe(gone);
    expect((await rejection(t.service.accept(me, 'x', now))).key).toBe(gone);
  });
});

describe('uçlar ve kuyruk', () => {
  it('oluşturulan teklif kuyruğa verilir', async () => {
    const offers = {
      options: vi.fn(async () => 'options'),
      create: vi.fn(async () => ({ id: OFFER })),
      cancel: vi.fn(async () => undefined),
      live: vi.fn(async () => new Map([[LISTING, { id: OFFER }]])),
      accept: vi.fn(async () => 'accepted'),
    };
    const queue = { enqueue: vi.fn(async () => undefined) };
    const seller = new ListingFavoriteOfferController(offers as never, queue as never);
    expect(await seller.options(me, LISTING)).toBe('options');
    expect(await seller.create(me, LISTING, { amountMinor: 5 })).toEqual({ id: OFFER });
    expect(queue.enqueue).toHaveBeenCalledWith('TR', OFFER);
    await seller.cancel(me, LISTING);
    expect(offers.cancel).toHaveBeenCalledWith(me, LISTING);
    const buyer = new FavoriteOffersController(offers as never);
    expect(await buyer.live(me, { ids: [LISTING] })).toEqual({ items: [{ id: OFFER }] });
    expect(await buyer.accept(me, OFFER)).toBe('accepted');
  });

  it('yalnızca bilinen işi ve marketi çalıştırır; işçi kapalıysa kurulmaz', async () => {
    const offers = { deliver: vi.fn(async () => 2) };
    const queue = new FavoriteOffersQueue(
      testEnv({ JOBS_WORKER_ENABLED: 'false' }),
      offers as never,
    );
    await queue.onApplicationBootstrap();
    expect(await queue.handle({ name: 'notify', data: { market: 'BG', id: OFFER } })).toBe(2);
    expect(offers.deliver).toHaveBeenCalledWith('BG', OFFER);
    await expect(queue.handle({ name: 'x', data: { market: 'BG', id: OFFER } })).rejects.toThrow(
      'Bilinmeyen iş',
    );
    await queue.onModuleDestroy();
  });
});
