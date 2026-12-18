import { card, result } from '../test/cards';
import {
  activeFilterCount,
  filtersFromParams,
  filtersToParams,
  INITIAL_SEARCH,
  searchQuery,
  searchReducer,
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
