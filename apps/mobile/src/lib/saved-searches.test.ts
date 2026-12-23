import type { SavedSearch } from './api/profile-types';
import { filtersFromSaved, savedSearchBody, suggestedSearchName } from './saved-searches';

const CATEGORY = { id: '22222222-2222-4222-8222-222222222222', name: 'Otomobil' };
const PLACE = '33333333-3333-4333-8333-333333333333';

describe('savedSearchBody', () => {
  it('süzgeçleri API biçimine çevirir; adı kırpar', () => {
    expect(
      savedSearchBody('  Ucuz Clio  ', {
        q: 'clio',
        category: CATEGORY,
        attributes: { marka: { values: ['renault'] }, km: { max: 100000 } },
        place: { id: PLACE, name: 'Kadıköy' },
        priceMin: 100_000_00,
        safePay: true,
        photos: true,
        business: true,
        sort: 'priceAsc',
      }),
    ).toEqual({
      name: 'Ucuz Clio',
      categoryId: CATEGORY.id,
      filters: {
        q: 'clio',
        placeId: PLACE,
        priceMin: 100_000_00,
        safePay: true,
        photos: true,
        business: true,
        sort: 'priceAsc',
        attributes: { marka: { values: ['renault'] }, km: { max: 100000 } },
      },
    });
  });

  it('cihaz konumu ve en yakın sıralaması kaydedilmez; kategorisiz alan süzgeci düşer', () => {
    expect(
      savedSearchBody('a'.repeat(100), {
        near: { lat: 41, lng: 29 },
        radiusKm: 10,
        sort: 'nearest',
        attributes: { marka: { values: ['x'] } },
      }),
    ).toEqual({ name: 'a'.repeat(80), categoryId: null, filters: {} });
  });
});

describe('suggestedSearchName', () => {
  it('kelime, yoksa kategori adı', () => {
    expect(suggestedSearchName({ q: 'bisiklet', category: CATEGORY })).toBe('bisiklet');
    expect(suggestedSearchName({ category: CATEGORY })).toBe('Otomobil');
    expect(suggestedSearchName({})).toBe('');
  });
});

describe('filtersFromSaved', () => {
  const saved = (overrides: Partial<SavedSearch> = {}): SavedSearch => ({
    id: 's1',
    name: 'Clio',
    categoryId: CATEGORY.id,
    category: { ...CATEGORY, slug: 'otomobil' },
    filters: {
      q: 'clio',
      placeId: PLACE,
      priceMax: 500_000_00,
      safePay: true,
      sort: 'newest',
      attributes: { marka: { values: ['renault'] } },
    },
    notify: true,
    createdAt: '2026-12-01T10:00:00.000Z',
    ...overrides,
  });

  it('arama süzgeçlerine çevirir; il/ilçe adı ayrıca gelir', () => {
    expect(filtersFromSaved(saved(), 'Kadıköy')).toEqual({
      q: 'clio',
      category: CATEGORY,
      attributes: { marka: { values: ['renault'] } },
      place: { id: PLACE, name: 'Kadıköy' },
      priceMax: 500_000_00,
      safePay: true,
      sort: 'newest',
    });
  });

  it('kategori kapatıldıysa kategori ve alan süzgeçleri düşer', () => {
    const filters = filtersFromSaved(saved({ category: null }));
    expect(filters.category).toBeUndefined();
    expect(filters.attributes).toBeUndefined();
    expect(filters.place).toEqual({ id: PLACE, name: '' });
  });
});
