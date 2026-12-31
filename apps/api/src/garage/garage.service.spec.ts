import { applyMarketOverrides } from '@argus/config';
import type { Market } from '@argus/types';
import type { AuthUser } from '../auth/auth.types.js';
import type { CatalogService } from '../catalog/catalog.service.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import type { ListingsService } from '../listings/listings.service.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import type { PlacesService } from '../places/places.service.js';
import type { PriceInsightService, ValueEstimate } from '../search/price-insight.service.js';
import { testEnv } from '../test-env.js';
import { GarageQueue } from './garage.queue.js';
import { GarageService } from './garage.service.js';

const NOW = new Date('2026-12-30T09:00:00Z');
const USER = { market: 'TR' as Market, userId: 'u1' } as AuthUser;
const day = (text: string) => new Date(`${text}T00:00:00.000Z`);
const CAR = { brand: 'renault', series: 'clio', year: 2020, km: 60_000 };
const ESTIMATE: ValueEstimate = {
  medianMinor: 80_000_000,
  lowMinor: 75_000_000,
  highMinor: 85_000_000,
  count: 9,
  scope: 'series',
};

const item = (extra: Record<string, unknown> = {}) => ({
  id: 'i1',
  userId: 'u1',
  categoryId: 'cars',
  name: null,
  attributes: CAR,
  placeId: null,
  listingId: null,
  values: [],
  dates: [],
  user: { id: 'u1', locale: 'tr' },
  ...extra,
});

function setup(
  options: {
    readonly items?: readonly unknown[];
    readonly dates?: readonly unknown[];
    readonly estimate?: ValueEstimate | null;
    readonly count?: number;
    readonly openListing?: { readonly id: string; readonly status: string } | null;
  } = {},
) {
  const estimate = options.estimate === undefined ? ESTIMATE : options.estimate;
  const db = {
    garageItem: {
      findMany: vi.fn(async () => options.items ?? []),
      findFirst: vi.fn(async () => options.items?.[0] ?? null),
      count: vi.fn(async () => options.count ?? 0),
      create: vi.fn(async () => ({ id: 'i1' })),
      update: vi.fn(async () => ({})),
      deleteMany: vi.fn(async () => ({ count: options.items?.length ?? 0 })),
    },
    garageValue: { upsert: vi.fn(async () => ({})), deleteMany: vi.fn(async () => ({})) },
    garageDate: {
      findMany: vi.fn(async () => options.dates ?? []),
      updateMany: vi.fn(async () => ({ count: 1 })),
      deleteMany: vi.fn(async () => ({})),
      createMany: vi.fn(async (_args: { data: unknown[] }) => ({})),
    },
    listing: {
      findFirst: vi.fn(async () => options.openListing ?? null),
      findMany: vi.fn(async () => (options.openListing ? [options.openListing] : [])),
    },
    $transaction: vi.fn(async (ops: unknown[]) => Promise.all(ops)),
  };
  const labels: Record<string, string> = { brand: 'Renault', series: 'Clio', rooms: '3+1' };
  const catalog = {
    idsByKeys: async () => ['cars', 'homes'],
    keysById: async () =>
      new Map([
        ['cars', 'vehicles.cars'],
        ['homes', 'realEstate.housing.sale'],
      ]),
    categoryNames: async () => new Map([['cars', 'Otomobil']]),
    validate: vi.fn(async (_market: Market, _id: string, values: Record<string, unknown>) => ({
      ok: true,
      values,
    })),
    displayAttributes: async (
      _market: Market,
      _locale: string,
      _id: string,
      values: Record<string, unknown>,
    ) =>
      Object.entries(values).map(([key, value]) => ({
        key,
        name: key,
        unit: key === 'km' ? 'km' : null,
        value,
        label: labels[key] ?? null,
      })),
  };
  const insight = { estimate: vi.fn(async () => estimate) };
  const listings = { create: vi.fn(async () => ({ id: 'l1' })) };
  const notifications = { notifySafely: vi.fn(async () => undefined) };
  const places = {
    find: async (_market: Market, id: string) => ({ id, level: id === 'il' ? 1 : 2 }),
    chain: async () => [
      { id: 'il', name: 'İstanbul' },
      { id: 'ilce', name: 'Kadıköy' },
    ],
  };
  const service = new GarageService(
    { db: () => db } as unknown as DatabaseRouter,
    catalog as unknown as CatalogService,
    places as unknown as PlacesService,
    insight as unknown as PriceInsightService,
    listings as unknown as ListingsService,
    notifications as unknown as NotificationsService,
  );
  return { db, insight, listings, notifications, service };
}

describe('GarageService', () => {
  it('liste: değer, bir yaş büyüğü, geçmiş ve son günler', async () => {
    const { service, insight } = setup({
      items: [
        item({
          listingId: 'l1',
          values: [{ week: day('2026-12-14'), medianMinor: 64_000_000n, currency: 'TRY' }],
          dates: [{ kind: 'inspection', dueOn: day('2027-01-06'), sentDays: null }],
        }),
        // Kategorisi markette olmayan kayıt gösterilmez.
        item({ id: 'i2', categoryId: 'kapali' }),
      ],
      openListing: { id: 'l1', status: 'DRAFT' },
    });
    const view = await service.list(USER, 'tr', NOW);
    expect(view.items).toHaveLength(1);
    expect(view.items[0]).toMatchObject({
      kind: 'VEHICLE',
      title: 'Renault Clio',
      facts: [{ text: 'Renault' }, { text: 'Clio' }, { text: '2020' }, { text: '60.000 km' }],
      estimate: { value: { amountMinor: 80_000_000, currency: 'TRY' }, count: 9 },
      nextYear: { amountMinor: 80_000_000 },
      change: { since: '2026-12-14', basisPoints: 2_500 },
      dates: [
        { kind: 'inspection', dueOn: '2027-01-06', daysLeft: 7 },
        { kind: 'insurance', dueOn: null, daysLeft: null },
        { kind: 'casco', dueOn: null, daysLeft: null },
      ],
      listing: { id: 'l1', status: 'DRAFT' },
    });
    expect(insight.estimate).toHaveBeenCalledWith('TR', {
      categoryId: 'cars',
      attributes: { ...CAR, year: 2019, km: 75_000 },
      placeId: null,
    });
    expect(view.categories.map((category) => category.kind)).toEqual(['VEHICLE', 'HOME']);
  });

  it('ekler: yalnızca sorulan alanlar ve marketin hatırlatmaları; ilk değer hemen yazılır', async () => {
    const { service, db } = setup();
    await service.create(
      USER,
      {
        categoryId: 'cars',
        name: null,
        attributes: { ...CAR, sunroof: true },
        dates: { inspection: '2027-03-01', vignette: '2027-02-01' },
      },
      NOW,
    );
    expect(db.garageItem.create).toHaveBeenCalledWith({
      data: {
        userId: 'u1',
        categoryId: 'cars',
        name: null,
        attributes: CAR,
        placeId: null,
        dates: { create: [{ kind: 'inspection', dueOn: day('2027-03-01') }] },
      },
    });
    expect(db.garageValue.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { itemId_week: { itemId: 'i1', week: day('2026-12-28') } },
      }),
    );
  });

  it('eksik alan, ilçesiz ev, bilinmeyen kategori ve dolu garaj', async () => {
    const { service } = setup();
    const add = (input: object) =>
      service.create(USER, { categoryId: 'cars', attributes: CAR, dates: {}, ...input }, NOW);
    await expect(add({ attributes: { brand: 'renault' } })).rejects.toMatchObject({ status: 400 });
    await expect(add({ categoryId: 'yok' })).rejects.toMatchObject({ status: 400 });
    const home = { categoryId: 'homes', attributes: { rooms: '3-1', area: 100 } };
    await expect(add(home)).rejects.toMatchObject({ status: 400 });
    await expect(add({ ...home, placeId: 'il' })).rejects.toMatchObject({ status: 400 });
    await expect(add({ ...home, placeId: 'ilce' })).resolves.toEqual({ id: 'i1' });
    await expect(
      setup({ count: 10 }).service.create(USER, { categoryId: 'cars', attributes: CAR, dates: {} }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('günceller: günü değişmeyen hatırlatma yeniden gitmez; başka araç olunca geçmiş silinir', async () => {
    const { service, db } = setup({
      items: [
        item({
          dates: [
            { kind: 'inspection', dueOn: day('2027-01-06'), sentDays: 30 },
            { kind: 'casco', dueOn: day('2027-01-06'), sentDays: 30 },
          ],
        }),
      ],
    });
    const save = (attributes: Record<string, unknown>) =>
      service.update(
        USER,
        'i1',
        {
          categoryId: 'cars',
          name: 'Aile arabası',
          attributes,
          dates: { inspection: '2027-01-06', casco: '2027-02-06' },
        },
        NOW,
      );
    await save({ ...CAR, km: 65_000 });
    expect(db.garageDate.createMany.mock.calls[0]![0].data).toEqual([
      { itemId: 'i1', kind: 'inspection', dueOn: day('2027-01-06'), sentDays: 30 },
      { itemId: 'i1', kind: 'casco', dueOn: day('2027-02-06'), sentDays: null },
    ]);
    expect(db.garageValue.deleteMany).not.toHaveBeenCalled();
    await save({ ...CAR, series: 'megane' });
    expect(db.garageValue.deleteMany).toHaveBeenCalledWith({ where: { itemId: 'i1' } });
  });

  it('ilana çevirir: ad, bilgiler ve tahmini fiyat dolu; açık ilanı varsa yenisi açılmaz', async () => {
    const { service, listings, db } = setup({ items: [item()] });
    expect(await service.draft(USER, 'tr', 'i1')).toEqual({ id: 'l1' });
    expect(listings.create).toHaveBeenCalledWith(USER, 'tr', {
      categoryId: 'cars',
      title: 'Renault Clio 2020',
      attributes: CAR,
      priceMinor: 80_000_000,
    });
    expect(db.garageItem.update).toHaveBeenCalledWith({
      where: { id: 'i1' },
      data: { listingId: 'l1' },
    });
    const open = setup({
      items: [item({ listingId: 'l9' })],
      openListing: { id: 'l9', status: 'ACTIVE' },
    });
    await open.service.draft(USER, 'tr', 'i1');
    expect(open.listings.create).not.toHaveBeenCalled();
  });

  it('evin adı oda ve alandan', async () => {
    const { service, listings } = setup({
      items: [
        item({ categoryId: 'homes', attributes: { rooms: '3-1', area: 100 }, placeId: 'ilce' }),
      ],
      estimate: null,
    });
    await service.draft(USER, 'tr', 'i1');
    expect(listings.create).toHaveBeenCalledWith(
      USER,
      'tr',
      expect.objectContaining({ title: '3+1 konut, 100 m²', placeId: 'ilce' }),
    );
    expect(listings.create.mock.calls[0]).not.toHaveProperty('2.priceMinor');
  });

  it('başkasının kaydı silinemez', async () => {
    await expect(setup().service.remove(USER, 'i1')).rejects.toMatchObject({ status: 404 });
    await expect(setup({ items: [item()] }).service.remove(USER, 'i1')).resolves.toBeUndefined();
  });

  it('haftalık kayıt: hesaplanamayan değer yazılmaz', async () => {
    expect(await setup({ items: [item(), item({ id: 'i2' })] }).service.snapshot('TR', NOW)).toBe(
      2,
    );
    const none = setup({ items: [item()], estimate: null });
    expect(await none.service.snapshot('TR', NOW)).toBe(0);
    expect(none.db.garageValue.upsert).not.toHaveBeenCalled();
  });

  it('hatırlatma: basamak önce işaretlenir, sonra bildirim gider', async () => {
    const date = (kind: string, dueOn: string, sentDays: number | null) => ({
      itemId: 'i1',
      kind,
      dueOn: day(dueOn),
      sentDays,
      item: item(),
    });
    const { service, db, notifications } = setup({
      dates: [date('inspection', '2027-01-06', 30), date('casco', '2027-01-20', 30)],
    });
    expect(await service.remind('TR', NOW)).toBe(1);
    expect(db.garageDate.updateMany).toHaveBeenCalledTimes(1);
    expect(db.garageDate.updateMany).toHaveBeenCalledWith({
      where: { itemId: 'i1', kind: 'inspection', dueOn: day('2027-01-06'), sentDays: 30 },
      data: { sentDays: 7 },
    });
    expect(notifications.notifySafely).toHaveBeenCalledWith(
      { market: 'TR', userId: 'u1' },
      { type: 'garageReminder', data: { item: 'Renault Clio', reminder: 'inspection', days: 7 } },
    );
  });

  it('garaj kapalıysa sayfa ve işler durur', async () => {
    applyMarketOverrides('TR', { garage: { enabled: false } });
    const { service } = setup({ items: [item()] });
    await expect(service.list(USER, 'tr')).rejects.toMatchObject({ status: 404 });
    expect(await service.snapshot('TR')).toBe(0);
    expect(await service.remind('TR')).toBe(0);
    applyMarketOverrides('TR', {});
  });
});

describe('GarageQueue', () => {
  it('bilinen işleri çalıştırır', async () => {
    const service = { snapshot: vi.fn(async () => 3), remind: vi.fn(async () => 2) };
    const queue = new GarageQueue(testEnv(), service as unknown as GarageService);
    await queue.onApplicationBootstrap();
    expect(await queue.handle({ name: 'snapshot', data: { market: 'TR' } }, NOW)).toBe(3);
    expect(await queue.handle({ name: 'remind', data: { market: 'BG' } }, NOW)).toBe(2);
    await expect(queue.handle({ name: 'yok', data: { market: 'TR' } })).rejects.toThrow();
    await expect(queue.handle({ name: 'remind', data: { market: 'DE' } })).rejects.toThrow();
    await queue.onModuleDestroy();
  });
});
