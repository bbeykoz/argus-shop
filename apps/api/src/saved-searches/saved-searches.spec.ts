import { authFor, rejection, USER_ID } from '../../test/kyc-helpers.js';
import type { CatalogService } from '../catalog/catalog.service.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import { SavedSearchesController } from './saved-searches.controller.js';
import { savedSearchCreateSchema, savedSearchUpdateSchema } from './saved-searches.schemas.js';
import { SavedSearchesService } from './saved-searches.service.js';

const CATEGORY = '0193a5b2-7c1e-7f00-8a00-000000000001';
const SEARCH = '0193a5b2-7c1e-7f00-8a00-000000000002';
const user = authFor('BG');
const at = new Date('2026-12-08T10:00:00Z');

function setup() {
  const db = {
    savedSearch: {
      findMany: vi.fn(async () => [
        {
          id: 's1',
          name: 'a',
          categoryId: CATEGORY,
          filters: { priceMax: 5 },
          notify: true,
          createdAt: at,
        },
        {
          id: 's2',
          name: 'b',
          categoryId: SEARCH,
          filters: { bad: 1 },
          notify: false,
          createdAt: at,
        },
        { id: 's3', name: 'c', categoryId: null, filters: {}, notify: true, createdAt: at },
      ]),
      count: vi.fn(async () => 0),
      create: vi.fn(async () => ({ id: SEARCH })),
      updateMany: vi.fn(async () => ({ count: 1 })),
      deleteMany: vi.fn(async () => ({ count: 1 })),
    },
  };
  const catalog = {
    listingCategory: vi.fn(async (_m: unknown, _l: unknown, id: string) => {
      if (id !== CATEGORY) throw new Error('not found');
      return {
        path: [
          { id: 'root', name: 'Мода', slug: 'moda' },
          { id, name: 'Обувки', slug: 'obuvki' },
        ],
      };
    }),
    subtree: vi.fn(async (_m: unknown, id: string) => (id === CATEGORY ? [id] : null)),
  };
  const service = new SavedSearchesService(
    { db: () => db } as unknown as DatabaseRouter,
    catalog as unknown as CatalogService,
  );
  return { db, service };
}

describe('SavedSearchesService', () => {
  it('listeler: kapanan kategori boş, bozuk filtre boş nesne', async () => {
    const { service } = setup();
    const { items } = await service.list(user, 'bg');
    expect(items.map((i) => [i.category?.slug ?? null, i.filters])).toEqual([
      ['obuvki', { priceMax: 5 }],
      [null, {}],
      [null, {}],
    ]);
  });

  it('oluşturur; sınır ve geçersiz kategori', async () => {
    const { db, service } = setup();
    expect(await service.create(user, { name: 'a', categoryId: CATEGORY, filters: {} })).toEqual({
      id: SEARCH,
    });
    expect(db.savedSearch.create).toHaveBeenCalledWith({
      data: { userId: USER_ID, name: 'a', categoryId: CATEGORY, filters: {}, notify: true },
    });
    await service.create(user, { name: 'b', filters: { sort: 'newest' }, notify: false });
    const bad = await rejection(
      service.create(user, { name: 'a', categoryId: SEARCH, filters: {} }),
    );
    expect(bad.key).toBe('catalog.errors.categoryNotFound');
    db.savedSearch.count.mockResolvedValueOnce(50);
    expect((await rejection(service.create(user, { name: 'a', filters: {} }))).key).toBe(
      'listing.savedSearches.errors.tooMany',
    );
  });

  it('günceller ve siler (yalnızca sahibininki)', async () => {
    const { db, service } = setup();
    await service.update(user, SEARCH, { name: 'x' });
    await service.update(user, SEARCH, { notify: false });
    expect(db.savedSearch.updateMany).toHaveBeenLastCalledWith({
      where: { id: SEARCH, userId: USER_ID },
      data: { notify: false },
    });
    db.savedSearch.updateMany.mockResolvedValueOnce({ count: 0 });
    expect((await rejection(service.update(user, SEARCH, { name: 'x' }))).key).toBe(
      'listing.savedSearches.errors.notFound',
    );
    expect((await rejection(service.update(user, 'x', {}))).key).toBe(
      'listing.savedSearches.errors.notFound',
    );
    await service.remove(user, 'x');
    await service.remove(user, SEARCH);
    expect(db.savedSearch.deleteMany).toHaveBeenCalledTimes(1);
  });
});

describe('kayıtlı arama uçları ve şemaları', () => {
  it('servise iletir; filtreler katı', async () => {
    const s = { list: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn() };
    const c = new SavedSearchesController(s as unknown as SavedSearchesService);
    await c.list(user, { market: 'BG', locale: 'tr' });
    expect(s.list).toHaveBeenCalledWith(user, 'tr');
    await c.create(user, { name: 'a', filters: {} });
    await c.update(user, SEARCH, { name: 'b' });
    await c.remove(user, SEARCH);
    expect(s.remove).toHaveBeenCalledWith(user, SEARCH);

    expect(savedSearchCreateSchema.parse({ name: ' a ' })).toEqual({ name: 'a', filters: {} });
    expect(
      savedSearchCreateSchema.safeParse({ name: 'a', filters: { priceMin: 1.5 } }).success,
    ).toBe(false);
    expect(
      savedSearchCreateSchema.parse({
        name: 'a',
        filters: {
          q: ' clio ',
          safePay: true,
          sort: 'recommended',
          attributes: { brand: { values: ['renault'] }, km: { max: 100_000 } },
        },
      }).filters,
    ).toEqual({
      q: 'clio',
      safePay: true,
      sort: 'recommended',
      attributes: { brand: { values: ['renault'] }, km: { max: 100_000 } },
    });
    for (const filters of [
      { sort: 'nearest' },
      { safePay: false },
      { attributes: { '1x': { values: ['a'] } } },
      { attributes: { brand: { values: [] } } },
      { attributes: Object.fromEntries(Array.from({ length: 31 }, (_, i) => [`k${i}`, {}])) },
    ]) {
      expect(savedSearchCreateSchema.safeParse({ name: 'a', filters }).success).toBe(false);
    }
    expect(
      savedSearchCreateSchema.safeParse({ name: 'a', filters: { priceMin: 1.5 } }).success,
    ).toBe(false);
    expect(savedSearchUpdateSchema.safeParse({}).success).toBe(false);
  });
});
