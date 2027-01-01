import { authFor, OTHER_ID, rejection, USER_ID } from '../../test/kyc-helpers.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import type { ListingsService } from '../listings/listings.service.js';
import { FavoriteListsController, FavoritesController } from './favorites.controller.js';
import { favoriteIdsSchema, favoriteUpdateSchema } from './favorites.schemas.js';
import type { FavoriteOffersService } from './favorite-offers.service.js';
import { FavoritesService, MAX_FAVORITES } from './favorites.service.js';

const LISTING = '0193a5b2-7c1e-7f00-8a00-000000000001';
const LIST = '0193a5b2-7c1e-7f00-8a00-000000000002';
const user = authFor('TR');
const at = new Date('2026-12-08T10:00:00Z');

function setup() {
  const db = {
    favorite: {
      findMany: vi.fn(async (): Promise<unknown[]> => []),
      findUnique: vi.fn(async (): Promise<unknown> => null),
      count: vi.fn(async () => 0),
      upsert: vi.fn(async (args: { create: { listId: string | null } }) => ({
        id: 'f1',
        listId: args.create.listId,
        notify: true,
      })),
      updateMany: vi.fn(async () => ({ count: 1 })),
      deleteMany: vi.fn(async () => ({ count: 1 })),
    },
    favoriteList: {
      findMany: vi.fn(async () => [{ id: LIST, name: 'Ayakkabı', _count: { favorites: 2 } }]),
      findFirst: vi.fn(async (): Promise<unknown> => ({ id: LIST })),
      count: vi.fn(async () => 0),
      create: vi.fn(async () => ({ id: LIST, name: 'Ayakkabı' })),
      update: vi.fn(async () => ({})),
      deleteMany: vi.fn(async () => ({ count: 1 })),
    },
    listing: {
      findUnique: vi.fn(async (): Promise<unknown> => ({
        status: 'ACTIVE',
        sellerId: OTHER_ID,
        priceMinor: 500n,
      })),
    },
  };
  const listings = {
    cards: vi.fn(async (_m: unknown, _l: unknown, rows: { id: string }[]) =>
      rows.map((r) => ({ id: r.id, title: 't' })),
    ),
  };
  const offers = { live: vi.fn(async () => new Map([['a', { id: 'o1' }]])) };
  const service = new FavoritesService(
    { db: () => db } as unknown as DatabaseRouter,
    listings as unknown as ListingsService,
    offers as unknown as FavoriteOffersService,
  );
  return { db, listings, offers, service };
}

describe('FavoritesService', () => {
  it('ekler: yayında olmayan, kendi ilanı ve sınır; listeyi korur veya değiştirir', async () => {
    const { db, service } = setup();
    await expect(service.add(user, LISTING)).resolves.toEqual({
      id: 'f1',
      listingId: LISTING,
      listId: null,
      notify: true,
      note: null,
    });
    expect(db.favorite.upsert).toHaveBeenLastCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ priceAtSave: 500n, listId: null }),
        update: {},
      }),
    );
    db.favorite.findUnique.mockResolvedValueOnce({ id: 'f1' });
    await service.add(user, LISTING, { listId: LIST });
    expect(db.favorite.count).toHaveBeenCalledTimes(1);
    expect(db.favorite.upsert).toHaveBeenLastCalledWith(
      expect.objectContaining({ update: { listId: LIST } }),
    );
    await service.add(user, LISTING, { note: 'Kilometresi düşük' });
    expect(db.favorite.upsert).toHaveBeenLastCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ note: 'Kilometresi düşük' }),
        update: { note: 'Kilometresi düşük' },
      }),
    );
    await service.add(user, LISTING, { note: null });
    expect(db.favorite.upsert).toHaveBeenLastCalledWith(
      expect.objectContaining({ update: { note: null } }),
    );

    expect((await rejection(service.add(user, 'x'))).key).toBe('listing.errors.notFound');
    db.listing.findUnique.mockResolvedValueOnce({ status: 'DRAFT', sellerId: OTHER_ID });
    expect((await rejection(service.add(user, LISTING))).key).toBe('listing.errors.notFound');
    db.listing.findUnique.mockResolvedValueOnce({ status: 'SOLD', sellerId: USER_ID });
    expect((await rejection(service.add(user, LISTING))).key).toBe(
      'listing.favorites.errors.ownListing',
    );
    db.favoriteList.findFirst.mockResolvedValueOnce(null);
    expect((await rejection(service.add(user, LISTING, { listId: LIST }))).key).toBe(
      'listing.favorites.errors.listNotFound',
    );
    db.favorite.count.mockResolvedValueOnce(MAX_FAVORITES);
    expect((await rejection(service.add(user, LISTING))).key).toBe(
      'listing.favorites.errors.tooMany',
    );
  });

  it('listeler: yayından kalkan ilanın içeriği gösterilmez; filtre ve sayfa', async () => {
    const { db, listings, service } = setup();
    const row = (id: string, status: string, priceAtSave: bigint | null) => ({
      id: `f-${id}`,
      listingId: id,
      listId: null,
      notify: true,
      createdAt: at,
      priceAtSave,
      listing: { id, status, currency: 'TRY' },
    });
    db.favorite.findMany.mockResolvedValueOnce([
      row('a', 'ACTIVE', 100n),
      row('b', 'REJECTED', null),
      ...Array.from({ length: 20 }, (_, i) => row(`x${i}`, 'SOLD', null)),
    ]);
    const page = await service.list(user, 'tr', 'none', 'bad-cursor');
    expect(page.items).toHaveLength(20);
    expect(page.items[0]).toMatchObject({
      listing: { id: 'a' },
      priceAtSave: { amountMinor: 100, currency: 'TRY' },
      offer: { id: 'o1' },
    });
    expect(page.items[1]).toMatchObject({ listing: null, priceAtSave: null, offer: null });
    expect(page.nextCursor).toBe('f-x17');
    expect(listings.cards.mock.calls[0]![2]).toHaveLength(19);
    expect(db.favorite.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { userId: USER_ID, listId: null } }),
    );
    await service.list(user, 'tr', LIST, LISTING);
    expect(db.favorite.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { userId: USER_ID, listId: LIST },
        cursor: { id: LISTING },
        skip: 1,
      }),
    );
    expect((await service.list(user, 'tr', undefined)).nextCursor).toBeNull();
    expect((await rejection(service.list(user, 'tr', '../x'))).key).toBe(
      'listing.favorites.errors.listNotFound',
    );
  });

  it('arama ve sıra bütün favorilere bakar; sayfa sırayı korur, sonraki sayfa imleçten', async () => {
    const { db, service } = setup();
    const light = (n: number) => ({
      id: `f${n}`,
      note: null,
      priceAtSave: null,
      listing: { title: `Bot ${n}`, status: 'ACTIVE', priceMinor: BigInt(n) },
    });
    const full = (id: string) => ({
      id,
      listingId: id,
      listId: null,
      notify: true,
      note: 'not',
      createdAt: at,
      priceAtSave: null,
      listing: { id, status: 'ACTIVE', currency: 'TRY' },
    });
    const all = [...Array.from({ length: 22 }, (_, i) => light(i)), { ...light(99), id: 'masa' }];
    all[22]!.listing.title = 'Masa';
    db.favorite.findMany
      .mockResolvedValueOnce(all)
      // Veritabanı başka sırayla döner.
      .mockResolvedValueOnce(Array.from({ length: 21 }, (_, i) => full(`f${i + 1}`)));
    const view = { q: 'bot', sort: 'priceDesc', show: 'all' } as const;
    const page = await service.list(user, 'tr', undefined, undefined, view);
    expect(page.items.map((i) => i.id).slice(0, 2)).toEqual(['f21', 'f20']);
    expect(page.items[0]!.note).toBe('not');
    expect(page.nextCursor).toBe('f2');
    expect(db.favorite.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { id: { in: expect.not.arrayContaining(['masa']) as unknown } },
      }),
    );
  });

  it('ilan sayfası için not', async () => {
    const { db, service } = setup();
    expect(await service.one(user, LISTING)).toEqual({ favorite: false, note: null });
    db.favorite.findUnique.mockResolvedValueOnce({ note: 'Pazarlık yap' });
    expect(await service.one(user, LISTING)).toEqual({ favorite: true, note: 'Pazarlık yap' });
    expect((await rejection(service.one(user, 'x'))).key).toBe('listing.errors.notFound');
  });

  it('içerir, günceller, çıkarır, toplu bildirim', async () => {
    const { db, service } = setup();
    expect(await service.contains(user, [])).toEqual([]);
    db.favorite.findMany.mockResolvedValueOnce([{ listingId: LISTING }]);
    expect(await service.contains(user, [LISTING, LIST])).toEqual([LISTING]);

    await service.update(user, LISTING, { listId: null, notify: false });
    expect(db.favorite.updateMany).toHaveBeenLastCalledWith({
      where: { userId: USER_ID, listingId: LISTING },
      data: { listId: null, notify: false },
    });
    await service.update(user, LISTING, { listId: LIST });
    await service.update(user, LISTING, { note: null });
    expect(db.favorite.updateMany).toHaveBeenLastCalledWith({
      where: { userId: USER_ID, listingId: LISTING },
      data: { note: null },
    });
    db.favorite.updateMany.mockResolvedValueOnce({ count: 0 });
    expect((await rejection(service.update(user, LISTING, { notify: true }))).key).toBe(
      'listing.errors.notFound',
    );
    expect((await rejection(service.update(user, 'x', {}))).key).toBe('listing.errors.notFound');

    await service.remove(user, 'x');
    await service.remove(user, LISTING);
    expect(db.favorite.deleteMany).toHaveBeenCalledTimes(1);
    await service.setNotifyAll(user, false);
    expect(db.favorite.updateMany).toHaveBeenLastCalledWith({
      where: { userId: USER_ID },
      data: { notify: false },
    });
  });

  it('favori listeleri: sınır, aynı ad, yeniden adlandırma, silme', async () => {
    const { db, service } = setup();
    db.favorite.count.mockResolvedValueOnce(3);
    expect(await service.lists(user)).toEqual({
      items: [{ id: LIST, name: 'Ayakkabı', count: 2 }],
      unlisted: 3,
    });
    expect(await service.createList(user, 'Ayakkabı')).toEqual({
      id: LIST,
      name: 'Ayakkabı',
      count: 0,
    });
    db.favoriteList.count.mockResolvedValueOnce(20);
    expect((await rejection(service.createList(user, 'x'))).key).toBe(
      'listing.favorites.errors.tooManyLists',
    );
    const duplicate = Object.assign(new Error('unique'), { code: 'P2002' });
    db.favoriteList.create.mockRejectedValueOnce(duplicate);
    expect((await rejection(service.createList(user, 'x'))).key).toBe(
      'listing.favorites.errors.duplicateList',
    );
    db.favoriteList.create.mockRejectedValueOnce(new Error('db down'));
    await expect(service.createList(user, 'x')).rejects.toThrow('db down');

    await service.renameList(user, LIST, 'Bot');
    expect(db.favoriteList.update).toHaveBeenCalledWith({
      where: { id: LIST },
      data: { name: 'Bot' },
    });
    db.favoriteList.update.mockRejectedValueOnce(duplicate);
    expect((await rejection(service.renameList(user, LIST, 'x'))).key).toBe(
      'listing.favorites.errors.duplicateList',
    );
    db.favoriteList.update.mockRejectedValueOnce(new Error('db down'));
    await expect(service.renameList(user, LIST, 'x')).rejects.toThrow('db down');

    await service.removeList(user, 'x');
    await service.removeList(user, LIST);
    expect(db.favoriteList.deleteMany).toHaveBeenCalledWith({
      where: { id: LIST, userId: USER_ID },
    });
  });
});

describe('favori uçları', () => {
  it('servise iletir; sorgu ve gövde şemaları', async () => {
    const s = {
      list: vi.fn(),
      contains: vi.fn(async () => [LISTING]),
      setNotifyAll: vi.fn(),
      add: vi.fn(),
      update: vi.fn(),
      remove: vi.fn(),
      one: vi.fn(),
      lists: vi.fn(),
      createList: vi.fn(),
      renameList: vi.fn(),
      removeList: vi.fn(),
    };
    const ctx = { market: 'TR', locale: 'en' } as const;
    const c = new FavoritesController(s as unknown as FavoritesService);
    await c.list(user, ctx, LIST, 5, { q: ' bot ', sort: 'drop', show: 'x' });
    expect(s.list).toHaveBeenCalledWith(user, 'en', LIST, undefined, {
      q: 'bot',
      sort: 'drop',
      show: 'all',
    });
    await c.one(user, LISTING);
    expect(s.one).toHaveBeenCalledWith(user, LISTING);
    expect(await c.ids(user, { ids: [LISTING] })).toEqual({ ids: [LISTING] });
    await c.notifyAll(user, { notify: false });
    await c.add(user, LISTING, { listId: LIST });
    expect(s.add).toHaveBeenCalledWith(user, LISTING, { listId: LIST });
    await c.update(user, LISTING, { notify: true });
    await c.remove(user, LISTING);
    expect(s.remove).toHaveBeenCalledWith(user, LISTING);

    const l = new FavoriteListsController(s as unknown as FavoritesService);
    await l.lists(user);
    await l.create(user, { name: 'a' });
    await l.rename(user, LIST, { name: 'b' });
    await l.remove(user, LIST);
    expect(s.renameList).toHaveBeenCalledWith(user, LIST, 'b');
    expect(s.removeList).toHaveBeenCalledWith(user, LIST);

    expect(favoriteIdsSchema.parse({ ids: `${LISTING},,${LIST}` }).ids).toEqual([LISTING, LIST]);
    expect(favoriteIdsSchema.safeParse({ ids: 'x' }).success).toBe(false);
    expect(favoriteUpdateSchema.safeParse({}).success).toBe(false);
    expect(favoriteUpdateSchema.parse({ note: '   ' })).toEqual({ note: null });
    expect(favoriteUpdateSchema.safeParse({ note: 'a'.repeat(501) }).success).toBe(false);
  });
});
