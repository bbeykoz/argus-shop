import { applyMarketOverrides } from '@argus/config';
import type { Market } from '@argus/types';
import type { AuthUser } from '../auth/auth.types.js';
import { IS_PUBLIC } from '../auth/decorators.js';
import type { CatalogService } from '../catalog/catalog.service.js';
import type { RequestContext } from '../context/request-context.js';
import type { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import type { BlocksService } from '../messaging/blocks.service.js';
import type { ModerationRulesService } from '../moderation/moderation-rules.service.js';
import { compileRules } from '../moderation/scanner.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import type { StorageService } from '../storage/storage.service.js';
import { testEnv } from '../test-env.js';
import { ListingViewingsController, MyViewingsController } from './viewings.controller.js';
import { ViewingsQueue } from './viewings.queue.js';
import { viewingPlanSchema } from './viewings.schemas.js';
import { ViewingsService } from './viewings.service.js';

// 4 Ocak 2027 Pazartesi, İstanbul'da 12.00.
const NOW = new Date('2027-01-04T09:00:00Z');
const TUESDAY = '2027-01-05T11:30:00.000Z';
const WEDNESDAY = '2027-01-06T11:30:00.000Z';
const BUYER = { market: 'TR' as Market, userId: 'buyer' } as AuthUser;
const SELLER = { market: 'TR' as Market, userId: 'seller' } as AuthUser;

interface Options {
  readonly slot?: Record<string, unknown> | null;
  readonly status?: string;
  readonly kycLevel?: number;
  readonly blocked?: boolean;
  /** Alıcının duran randevuları. */
  readonly active?: readonly { listingId: string; startsAt: Date }[];
  readonly rows?: readonly unknown[];
  readonly count?: number;
  readonly booked?: number;
  readonly category?: string;
  readonly note?: string | null;
}

function setup(options: Options = {}) {
  const listing = {
    id: 'home',
    title: 'Deniz manzaralı daire',
    sellerId: 'seller',
    status: options.status ?? 'ACTIVE',
    categoryId: 'c1',
    viewingPlan: options.note === null ? null : { noteEnc: 'enc:Kapıda buluşalım' },
  };
  const slot =
    options.slot === null
      ? null
      : {
          id: 's1',
          listingId: 'home',
          startsAt: new Date(TUESDAY),
          buyerId: null,
          remindedHours: null,
          listing,
          ...options.slot,
        };
  const changed = vi.fn(async () => ({ count: options.count ?? 1 }));
  const removed = vi.fn(async () => ({ count: options.count ?? 1 }));
  const db = {
    $queryRaw: vi.fn(async () => []),
    $transaction: vi.fn(async (run: (tx: unknown) => Promise<unknown>): Promise<unknown> =>
      run(db),
    ),
    listing: { findUnique: vi.fn(async () => listing) },
    listingPhoto: {
      findMany: vi.fn(async () => [{ listingId: 'home', publicKey: 'TR/home/p1' }]),
    },
    user: {
      findUnique: vi.fn(async () => ({
        kycLevel: options.kycLevel ?? 1,
        locale: 'tr',
        profile: { displayName: 'Ayşe' },
      })),
    },
    viewingPlan: { upsert: vi.fn(async () => ({})) },
    viewingSlot: {
      findMany: vi.fn(async () => options.rows ?? options.active ?? []),
      findUnique: vi.fn(async () => slot),
      findFirst: vi.fn(async () => slot),
      count: vi.fn(async () => options.booked ?? 0),
      updateMany: changed,
      deleteMany: removed,
      createMany: vi.fn(async () => ({})),
    },
  };
  const notifications = { notifySafely: vi.fn(async () => undefined) };
  const service = new ViewingsService(
    { db: () => db } as unknown as DatabaseRouter,
    {
      keysById: async () => new Map([['c1', options.category ?? 'realEstate.housing.sale']]),
    } as unknown as CatalogService,
    { ruleSet: async () => compileRules([]) } as unknown as ModerationRulesService,
    {
      between: async () => ({ byA: options.blocked ?? false, byB: false }),
    } as unknown as BlocksService,
    notifications as unknown as NotificationsService,
    { publicUrl: (key: string) => `https://cdn/${key}` } as unknown as StorageService,
    {
      encrypt: (_market: Market, text: string) => `enc:${text}`,
      decrypt: (_market: Market, text: string) => text.slice(4),
    } as unknown as PiiCrypto,
  );
  const sent = () =>
    (notifications.notifySafely.mock.calls as unknown[][]).map(([to, input]) => [
      (to as { userId: string }).userId,
      (input as { type: string }).type,
    ]);
  return { service, db, notifications, sent };
}

afterEach(() => applyMarketOverrides('TR', {}));

describe('satıcının saatleri', () => {
  it('boş saatler listeyle değişir, alınmış olan kalır, not şifreli yazılır', async () => {
    const { service, db } = setup();
    await service.savePlan(
      SELLER,
      'tr',
      'home',
      { times: [TUESDAY, WEDNESDAY, TUESDAY], note: ' Kapının önünde ' },
      NOW,
    );
    const times = [new Date(TUESDAY), new Date(WEDNESDAY)];
    expect(db.viewingSlot.deleteMany).toHaveBeenCalledWith({
      where: { listingId: 'home', buyerId: null, startsAt: { notIn: times } },
    });
    expect(db.viewingSlot.createMany).toHaveBeenCalledWith({
      data: times.map((startsAt) => ({ listingId: 'home', startsAt })),
      skipDuplicates: true,
    });
    expect(db.viewingPlan.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ update: { noteEnc: 'enc:Kapının önünde' } }),
    );
  });

  it('geçmiş saat, uzun not, telefonlu not ve sınırı aşan liste kabul edilmez', async () => {
    const save = (options: Options, times: string[], note?: string) =>
      setup(options).service.savePlan(SELLER, 'tr', 'home', { times, note }, NOW);
    await expect(save({}, ['2027-01-01T11:30:00.000Z'])).rejects.toMatchObject({
      key: 'common.errors.validation',
    });
    await expect(save({}, [], 'a'.repeat(301))).rejects.toMatchObject({
      key: 'common.errors.validation',
    });
    await expect(save({}, [], 'Beni 0532 123 45 67 numaradan arayın')).rejects.toMatchObject({
      key: 'listing.errors.viewingNote',
    });
    await expect(save({ booked: 80 }, [TUESDAY])).rejects.toMatchObject({
      key: 'listing.errors.viewingTooMany',
    });
    await expect(save({ status: 'PASSIVE' }, [TUESDAY])).rejects.toMatchObject({
      key: 'listing.errors.viewingInactive',
    });
  });

  it('başkasının ilanı, başka kategori ve kapalı özellik bulunamaz', async () => {
    const missing = { key: 'common.errors.notFound' };
    await expect(setup().service.plan(BUYER, 'home', NOW)).rejects.toMatchObject(missing);
    await expect(
      setup({ category: 'vehicles.cars' }).service.plan(SELLER, 'home', NOW),
    ).rejects.toMatchObject(missing);
    applyMarketOverrides('TR', { viewings: { enabled: false } });
    await expect(setup().service.plan(SELLER, 'home', NOW)).rejects.toMatchObject(missing);
    await expect(setup().service.book(BUYER, 's1', NOW)).rejects.toMatchObject(missing);
    expect((await setup().service.open('TR', 'home', NOW)).slots).toEqual([]);
  });

  it('ekranda açık ve alınmış saatler, notuyla', async () => {
    const rows = [
      { startsAt: new Date(TUESDAY), buyerId: null },
      { startsAt: new Date(WEDNESDAY), buyerId: 'buyer' },
    ];
    expect(await setup({ rows }).service.plan(SELLER, 'home', NOW)).toEqual({
      listing: { id: 'home', title: 'Deniz manzaralı daire' },
      note: 'Kapıda buluşalım',
      slots: [
        { startsAt: TUESDAY, booked: false },
        { startsAt: WEDNESDAY, booked: true },
      ],
    });
  });
});

describe('randevu almak', () => {
  it('saat alıcıya yazılır, satıcı tarih ve adla öğrenir', async () => {
    const { service, db, notifications } = setup();
    await service.book(BUYER, 's1', NOW);
    expect(db.viewingSlot.updateMany).toHaveBeenCalledWith({
      where: { id: 's1', buyerId: null },
      data: { buyerId: 'buyer', bookedAt: NOW, remindedHours: null },
    });
    expect(notifications.notifySafely).toHaveBeenCalledWith(
      { market: 'TR', userId: 'seller' },
      {
        type: 'viewingBooked',
        data: {
          listingTitle: 'Deniz manzaralı daire',
          person: 'Ayşe',
          when: expect.stringContaining('14:30'),
        },
      },
    );
  });

  it('24 saatten yakın randevuda ilk hatırlatma gönderilmiş sayılır', async () => {
    const { service, db } = setup({ slot: { startsAt: new Date('2027-01-04T15:00:00Z') } });
    await service.book(BUYER, 's1', NOW);
    expect(db.viewingSlot.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ remindedHours: 24 }) }),
    );
  });

  it.each([
    [{ slot: null }, 'common.errors.notFound'],
    [{ status: 'SOLD' }, 'common.errors.notFound'],
    [{ kycLevel: 0 }, 'listing.errors.viewingPhone'],
    [{ blocked: true }, 'listing.errors.viewingBlocked'],
    [{ slot: { startsAt: new Date('2027-01-04T10:00:00Z') } }, 'listing.errors.viewingTaken'],
    [{ count: 0 }, 'listing.errors.viewingTaken'],
    [
      { active: [{ listingId: 'home', startsAt: new Date(WEDNESDAY) }] },
      'listing.errors.viewingExists',
    ],
    [
      { active: [{ listingId: 'other', startsAt: new Date(TUESDAY) }] },
      'listing.errors.viewingClash',
    ],
    [
      {
        active: Array.from({ length: 5 }, (_, i) => ({
          listingId: `l${i}`,
          startsAt: new Date(WEDNESDAY),
        })),
      },
      'listing.errors.viewingLimit',
    ],
  ] as const)('%j kabul edilmez: %s', async (options, key) => {
    const { service, sent } = setup(options);
    await expect(service.book(BUYER, 's1', NOW)).rejects.toMatchObject({ key });
    expect(sent()).toEqual([]);
  });

  it('kendi ilanına randevu alınmaz', async () => {
    await expect(setup().service.book(SELLER, 's1', NOW)).rejects.toMatchObject({
      key: 'listing.errors.viewingOwn',
    });
  });
});

describe('iptal', () => {
  const slot = { buyerId: 'buyer' };

  it('alıcı vazgeçince saat yeniden açılır, satıcı öğrenir', async () => {
    const { service, db, sent } = setup({ slot });
    await service.cancel(BUYER, 's1', NOW);
    expect(db.viewingSlot.updateMany).toHaveBeenCalledWith({
      where: { id: 's1', buyerId: 'buyer' },
      data: { buyerId: null, bookedAt: null, remindedHours: null },
    });
    expect(sent()).toEqual([['seller', 'viewingCancelled']]);
  });

  it('satıcı iptal edince saat kalkar, alıcı öğrenir', async () => {
    const { service, db, sent } = setup({ slot });
    await service.cancel(SELLER, 's1', NOW);
    expect(db.viewingSlot.deleteMany).toHaveBeenCalledWith({
      where: { id: 's1', buyerId: 'buyer' },
    });
    expect(sent()).toEqual([['buyer', 'viewingCancelled']]);
  });

  it('ikinci iptal yeniden bildirmez; olmayan randevu bulunamaz', async () => {
    const again = setup({ slot, count: 0 });
    await again.service.cancel(BUYER, 's1', NOW);
    expect(again.sent()).toEqual([]);
    await expect(setup({ slot: null }).service.cancel(BUYER, 's1', NOW)).rejects.toMatchObject({
      key: 'common.errors.notFound',
    });
  });
});

describe('randevularım', () => {
  it('iki taraf da karşısındakini ve notu görür', async () => {
    const rows = [
      {
        id: 's1',
        listingId: 'home',
        startsAt: new Date(TUESDAY),
        buyerId: 'buyer',
        buyer: { profile: { displayName: 'Ayşe' } },
        listing: {
          id: 'home',
          title: 'Daire',
          sellerId: 'seller',
          seller: { profile: { displayName: 'Mehmet' } },
          viewingPlan: { noteEnc: 'enc:Kapıda' },
        },
      },
    ];
    const buyer = await setup({ rows }).service.mine(BUYER, 'home', NOW);
    expect(buyer).toEqual({
      slotMinutes: 30,
      items: [
        {
          id: 's1',
          role: 'BUYER',
          startsAt: TUESDAY,
          listing: { id: 'home', title: 'Daire', cover: expect.stringContaining('TR/home/p1') },
          person: 'Mehmet',
          note: 'Kapıda',
        },
      ],
    });
    const seller = await setup({ rows }).service.mine(SELLER, undefined, NOW);
    expect(seller.items[0]).toMatchObject({ role: 'SELLER', person: 'Ayşe' });
  });
});

describe('hatırlatma', () => {
  const row = (extra: Record<string, unknown>, status = 'ACTIVE') => ({
    id: 's1',
    buyerId: 'buyer',
    startsAt: new Date('2027-01-05T08:00:00Z'),
    remindedHours: null,
    listing: { title: 'Daire', sellerId: 'seller', status },
    ...extra,
  });

  it('iki tarafa bir kez gider; gönderilmiş basamak yinelenmez', async () => {
    const { service, db, sent } = setup({ rows: [row({})] });
    expect(await service.remind('TR', NOW)).toBe(2);
    expect(db.viewingSlot.updateMany).toHaveBeenCalledWith({
      where: { id: 's1', buyerId: 'buyer', remindedHours: null },
      data: { remindedHours: 24 },
    });
    expect(sent()).toEqual([
      ['buyer', 'viewingReminder'],
      ['seller', 'viewingReminder'],
    ]);
    const again = setup({ rows: [row({ remindedHours: 24 })] });
    expect(await again.service.remind('TR', NOW)).toBe(0);
    const raced = setup({ rows: [row({})], count: 0 });
    expect(await raced.service.remind('TR', NOW)).toBe(0);
  });

  it('satılan ilanın randevusu iptal edilir, alıcı öğrenir', async () => {
    const { service, sent } = setup({ rows: [row({}, 'SOLD')] });
    expect(await service.remind('TR', NOW)).toBe(1);
    expect(sent()).toEqual([['buyer', 'viewingCancelled']]);
  });

  it('kapalı özellik hatırlatmaz; kuyruk yalnızca bildiği işi yapar', async () => {
    applyMarketOverrides('TR', { viewings: { enabled: false } });
    const { service, sent } = setup({ rows: [row({})] });
    const queue = new ViewingsQueue(testEnv(), service);
    await queue.onApplicationBootstrap();
    expect(await queue.handle({ name: 'remind', data: { market: 'TR' } }, NOW)).toBe(0);
    expect(sent()).toEqual([]);
    await expect(queue.handle({ name: 'x', data: { market: 'TR' } })).rejects.toThrow('x');
    await expect(queue.handle({ name: 'remind', data: { market: 'XX' } })).rejects.toThrow('XX');
    await queue.onModuleDestroy();
  });
});

describe('uçlar', () => {
  it('boş saatler herkese açık, gerisi oturumla', async () => {
    const service = {
      open: vi.fn(),
      mine: vi.fn(),
      plan: vi.fn(),
      savePlan: vi.fn(),
      book: vi.fn(),
      cancel: vi.fn(),
    };
    const typed = service as unknown as ViewingsService;
    const ctx = { market: 'TR', locale: 'tr' } as RequestContext;
    new ListingViewingsController(typed).open(ctx, 'home');
    expect(service.open).toHaveBeenCalledWith('TR', 'home');
    expect(Reflect.getMetadata(IS_PUBLIC, ListingViewingsController.prototype.open as object)).toBe(
      true,
    );
    const mine = new MyViewingsController(typed);
    mine.mine(BUYER, 'home');
    mine.plan(SELLER, 'home');
    const body = { times: [TUESDAY] };
    await mine.savePlan(SELLER, ctx, 'home', body);
    await mine.book(BUYER, 's1');
    await mine.cancel(BUYER, 's1');
    expect(service.mine).toHaveBeenCalledWith(BUYER, 'home');
    expect(service.plan).toHaveBeenCalledWith(SELLER, 'home');
    expect(service.savePlan).toHaveBeenCalledWith(SELLER, 'tr', 'home', body);
    expect(service.book).toHaveBeenCalledWith(BUYER, 's1');
    expect(service.cancel).toHaveBeenCalledWith(BUYER, 's1');
    expect(viewingPlanSchema.safeParse({ times: ['yarın'] }).success).toBe(false);
  });
});
