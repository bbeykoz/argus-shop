import { card, result } from '../test/cards';
import type { FacetView } from './api/listing-types';
import {
  activeFilterCount,
  availableSorts,
  filtersFromParams,
  filtersToParams,
  INITIAL_SEARCH,
  searchQuery,
  searchReducer,
  setAttribute,
  toggleValue,
  visibleFacets,
  withCategory,
  withoutLocation,
  type SearchFilters,
} from './search';

const CATEGORY = { id: '11111111-1111-4111-8111-111111111111', name: 'Telefon' };

describe('süzgeç parametreleri', () => {
  it('rota parametrelerine gidip gelir', () => {
    const filters: SearchFilters = {
      q: 'iphone',
      category: CATEGORY,
      priceMin: 100_00,
      priceMax: 5_000_00,
      safePay: true,
      photos: true,
      business: true,
      sort: 'priceAsc',
    };
    expect(filtersFromParams(filtersToParams(filters))).toEqual(filters);
  });

  it('geçersiz değerleri yok sayar', () => {
    expect(
      filtersFromParams({
        q: '  ',
        category: 'kategori',
        priceMin: '-5',
        priceMax: '1e9',
        safePay: 'evet',
        sort: 'cheapest',
      }),
    ).toEqual({});
  });

  it('dizi parametresinde ilkini alır', () => {
    expect(filtersFromParams({ q: ['a', 'b'] })).toEqual({ q: 'a' });
  });
});

describe('searchQuery', () => {
  it('API sorgusunu kurar; önerilen sıralama varsayılandır', () => {
    const query = new URLSearchParams(
      searchQuery({
        q: 'bisiklet',
        category: CATEGORY,
        priceMax: 2_000_00,
        safePay: true,
        sort: 'recommended',
      }),
    );
    expect(Object.fromEntries(query)).toEqual({
      q: 'bisiklet',
      category: CATEGORY.id,
      priceMax: '200000',
      safePay: 'true',
      size: '24',
    });
  });

  it('sonraki sayfa için imleç ekler', () => {
    const query = new URLSearchParams(
      searchQuery({ sort: 'newest', photos: true, business: true }, 'abc'),
    );
    expect(query.get('cursor')).toBe('abc');
    expect(query.get('sort')).toBe('newest');
    expect(query.get('photos')).toBe('true');
    expect(query.get('business')).toBe('true');
  });
});

describe('activeFilterCount', () => {
  it('kelime, kategori ve sıralamayı saymaz', () => {
    expect(activeFilterCount({ q: 'x', category: CATEGORY, sort: 'newest' })).toBe(0);
    expect(
      activeFilterCount({ priceMin: 1, priceMax: 2, safePay: true, photos: true, business: true }),
    ).toBe(4);
  });
});

describe('searchReducer', () => {
  it('ilk sayfayı yazar, sonraki sayfayı yinelenenleri atlayarak ekler', () => {
    let state = searchReducer(INITIAL_SEARCH, { type: 'start', mode: 'loading' });
    state = searchReducer(state, {
      type: 'page',
      append: false,
      result: result([card(1), card(2)], {
        nextCursor: 'c1',
        total: { value: 3, exact: true },
        promoted: [card(9)],
      }),
    });
    expect(state).toMatchObject({ status: 'ready', total: 3, nextCursor: 'c1' });
    expect(state.promoted).toHaveLength(1);

    state = searchReducer(state, { type: 'start', mode: 'loadingMore' });
    expect(state.items).toHaveLength(2);
    state = searchReducer(state, {
      type: 'page',
      append: true,
      result: result([card(2), card(3)]),
    });
    expect(state.items.map((item) => item.slug)).toEqual(['ilan-1', 'ilan-2', 'ilan-3']);
    expect(state.nextCursor).toBeNull();
    expect(state.total).toBe(3);
  });

  it('yeni arama listeyi sıfırlar, yenileme listeyi korur', () => {
    const ready = searchReducer(INITIAL_SEARCH, {
      type: 'page',
      append: false,
      result: result([card(1)]),
    });
    expect(searchReducer(ready, { type: 'start', mode: 'loading' }).items).toHaveLength(0);
    expect(searchReducer(ready, { type: 'start', mode: 'refreshing' }).items).toHaveLength(1);
  });

  it('hatayı listeyi silmeden kaydeder', () => {
    const ready = searchReducer(INITIAL_SEARCH, {
      type: 'page',
      append: false,
      result: result([card(1)]),
    });
    expect(searchReducer(ready, { type: 'fail', message: 'olmadı' })).toMatchObject({
      status: 'error',
      error: 'olmadı',
      items: [expect.objectContaining({ slug: 'ilan-1' })],
    });
  });
});

const PLACE = { id: '44444444-4444-4444-8444-444444444444', name: 'Kadıköy, İstanbul' };

const select = (
  key: string,
  dependsOn: string | null = null,
  values: string[] = [],
): FacetView => ({
  key,
  type: 'SELECT',
  name: key,
  unit: null,
  dependsOn,
  buckets: values.map((value) => ({ value, label: null, count: 1 })),
});
const FACETS: FacetView[] = [
  select('brand', null, ['renault', 'fiat']),
  select('model', 'brand', ['clio']),
  select('trim', 'model', ['joy']),
  { key: 'km', type: 'NUMBER', name: 'Km', unit: 'km', dependsOn: null, min: 0, max: 300000 },
  { key: 'built', type: 'DATE', name: 'Tarih', unit: null, dependsOn: null, min: 0, max: 1 },
  select('fuel'),
];

describe('kategori alanı süzgeçleri', () => {
  it('rota parametrelerine ve API sorgusuna `a.` önekiyle gider', () => {
    const filters: SearchFilters = {
      category: CATEGORY,
      attributes: { brand: { values: ['renault', 'fiat'] }, km: { min: 10000, max: 50000.5 } },
    };
    const params = filtersToParams(filters);
    expect(params).toMatchObject({
      'a.brand': 'renault,fiat',
      'a.km.min': '10000',
      'a.km.max': '50000.5',
    });
    expect(filtersFromParams(params)).toEqual(filters);
    expect(Object.fromEntries(new URLSearchParams(searchQuery(filters)))).toMatchObject({
      'a.brand': 'renault,fiat',
      'a.km.min': '10000',
    });
  });

  it('kategori yoksa alan süzgeçlerini yok sayar; geçersiz adları atar', () => {
    expect(filtersFromParams({ 'a.brand': 'renault' })).toEqual({});
    expect(
      filtersFromParams({
        category: CATEGORY.id,
        'a.brand': ' , ',
        'a.km.min': 'çok',
        'a.1x': 'y',
        'b.brand': 'x',
      }),
    ).toEqual({ category: { id: CATEGORY.id, name: '' } });
    expect(searchQuery({ attributes: { brand: { values: ['x'] } } })).not.toContain('brand');
    expect(
      searchQuery({ category: CATEGORY, attributes: { 'bad key': { values: ['x'] } } }),
    ).not.toContain('bad');
  });

  it('üst alan boşalınca bağımlı alanlar zincirle temizlenir', () => {
    let attributes = toggleValue(undefined, 'brand', 'renault', FACETS);
    attributes = toggleValue(attributes, 'model', 'clio', FACETS);
    attributes = toggleValue(attributes, 'trim', 'joy', FACETS);
    attributes = setAttribute(attributes, 'km', { min: 5 }, FACETS);
    expect(Object.keys(attributes!)).toEqual(['brand', 'model', 'trim', 'km']);
    expect(toggleValue(attributes, 'brand', 'renault', FACETS)).toEqual({ km: { min: 5 } });
    expect(toggleValue({ fuel: { values: ['lpg'] } }, 'fuel', 'lpg', FACETS)).toBeUndefined();
  });

  it('bağımlı alan üstünde seçim varken görünür; tarih alanı gösterilmez', () => {
    const keys = (attributes?: Parameters<typeof visibleFacets>[1]) =>
      visibleFacets(FACETS, attributes).map((f) => f.key);
    expect(keys()).toEqual(['brand', 'km']);
    expect(keys({ brand: { values: ['renault'] } })).toEqual(['brand', 'model', 'km']);
    expect(keys({ fuel: { values: ['lpg'] } })).toEqual(['brand', 'km', 'fuel']);
  });

  it('kategori değişince alan süzgeçleri temizlenir', () => {
    const filters: SearchFilters = {
      q: 'clio',
      category: CATEGORY,
      attributes: { brand: { values: ['renault'] } },
    };
    expect(withCategory(filters, { id: PLACE.id, name: 'Başka' })).toEqual({
      q: 'clio',
      category: { id: PLACE.id, name: 'Başka' },
    });
    expect(withCategory(filters, undefined)).toEqual({ q: 'clio' });
  });

  it('süzgeç sayısına her alan bir kez katılır', () => {
    expect(
      activeFilterCount({
        category: CATEGORY,
        attributes: { brand: { values: ['a', 'b'] }, km: { min: 1 } },
      }),
    ).toBe(2);
  });
});

describe('konum süzgeci', () => {
  it('cihaz konumunu yuvarlayıp yarıçapla gönderir; yarıçap verilmezse 25 km', () => {
    const near = { lat: 40.98765, lng: 29.02811 };
    expect(Object.fromEntries(new URLSearchParams(searchQuery({ near, sort: 'nearest' })))).toEqual(
      {
        near: '40.99,29.03',
        radiusKm: '25',
        sort: 'nearest',
        size: '24',
      },
    );
    const params = filtersToParams({ near, radiusKm: 10, sort: 'nearest' });
    expect(params).toEqual({ near: '40.99,29.03', radiusKm: '10', sort: 'nearest' });
    expect(filtersFromParams(params)).toEqual({
      near: { lat: 40.99, lng: 29.03 },
      radiusKm: 10,
      sort: 'nearest',
    });
    expect(activeFilterCount({ near })).toBe(1);
  });

  it('il/ilçe seçimini gönderir; ikisi birden gelirse cihaz konumu geçerlidir', () => {
    expect(searchQuery({ place: PLACE })).toContain(`place=${PLACE.id}`);
    expect(filtersFromParams(filtersToParams({ place: PLACE }))).toEqual({ place: PLACE });
    expect(filtersFromParams({ near: '41,29', place: PLACE.id, radiusKm: '7' })).toEqual({
      near: { lat: 41, lng: 29 },
    });
  });

  it('geçersiz konumu ve konumsuz en yakın sıralamasını yok sayar', () => {
    expect(filtersFromParams({ near: '91,29' })).toEqual({});
    expect(filtersFromParams({ near: 'istanbul' })).toEqual({});
    expect(filtersFromParams({ place: 'kadikoy' })).toEqual({});
    expect(filtersFromParams({ sort: 'nearest' })).toEqual({});
    expect(searchQuery({ sort: 'nearest' })).not.toContain('sort');
  });

  it('en yakın sıralaması yalnızca konum varken sunulur; konum bırakılınca önerilene döner', () => {
    expect(availableSorts({})).not.toContain('nearest');
    expect(availableSorts({ place: PLACE })).toContain('nearest');
    expect(withoutLocation({ q: 'x', place: PLACE, sort: 'nearest' })).toEqual({ q: 'x' });
    expect(withoutLocation({ near: { lat: 1, lng: 2 }, radiusKm: 5, sort: 'priceAsc' })).toEqual({
      sort: 'priceAsc',
    });
  });
});
