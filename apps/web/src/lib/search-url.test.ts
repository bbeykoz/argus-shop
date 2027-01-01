import { describe, expect, it } from 'vitest';
import {
  apiAttributeFilters,
  apiQuery,
  decodeSearch,
  defaultSort,
  defaultView,
  encodeSearch,
  paramNames,
  pathAttributes,
  savedFilters,
  savedSearchQuery,
  type FilterAttribute,
  type SearchState,
} from './search-url';

const CAT = '0b6c2a5e-3f1d-4c3b-9a7e-1f2d3c4b5a69';
const PLACE = '1b6c2a5e-3f1d-4c3b-9a7e-1f2d3c4b5a69';

const TR: readonly FilterAttribute[] = [
  { key: 'year', type: 'NUMBER', name: 'Yıl', dependsOn: null },
  { key: 'km', type: 'NUMBER', name: 'Kilometre', dependsOn: null },
  { key: 'fuel', type: 'SELECT', name: 'Yakıt', dependsOn: null },
  { key: 'damageRecord', type: 'BOOLEAN', name: 'Hasar kaydı var', dependsOn: null },
  { key: 'brand', type: 'SELECT', name: 'Marka', dependsOn: null },
  { key: 'model', type: 'SELECT', name: 'Model', dependsOn: 'brand' },
  { key: 'extras', type: 'MULTISELECT', name: 'Donanım', dependsOn: null },
];
const CARS: readonly FilterAttribute[] = [
  { key: 'model', type: 'SELECT', name: 'Model', dependsOn: 'series' },
  { key: 'series', type: 'SELECT', name: 'Seri', dependsOn: 'brand' },
  { key: 'brand', type: 'SELECT', name: 'Marka', dependsOn: null },
  { key: 'km', type: 'NUMBER', name: 'Kilometre', dependsOn: null },
];
const BG: readonly FilterAttribute[] = [
  { key: 'year', type: 'NUMBER', name: 'Година', dependsOn: null },
  { key: 'brand', type: 'SELECT', name: 'Марка', dependsOn: null },
  { key: 'model', type: 'SELECT', name: 'Модел', dependsOn: 'brand' },
];
const tr = { currency: 'TRY' as const, locale: 'tr' as const };

describe('paramNames', () => {
  it('dildeki addan; çakışmada anahtar', () => {
    expect(Object.fromEntries(paramNames(TR))).toEqual({
      year: 'yil',
      km: 'kilometre',
      fuel: 'yakit',
      damageRecord: 'hasar_kaydi_var',
      brand: 'marka',
      model: 'model',
      extras: 'donanim',
    });
    expect(paramNames(BG).get('year')).toBe('godina');
    const clash: FilterAttribute[] = [
      { key: 'a', type: 'SELECT', name: 'Sort', dependsOn: null },
      { key: 'b', type: 'SELECT', name: 'Renk', dependsOn: null },
      { key: 'c', type: 'SELECT', name: 'Renk', dependsOn: null },
      { key: 'd', type: 'SELECT', name: '—', dependsOn: null },
      { key: 'e', type: 'SELECT', name: 'B min', dependsOn: null },
    ];
    expect(Object.fromEntries(paramNames(clash))).toEqual({
      a: 'a',
      b: 'renk',
      c: 'c',
      d: 'd',
      e: 'e',
    });
  });

  it('yol alanları: bağımlısı olan seçimli alan', () => {
    expect(pathAttributes(TR).map((a) => a.key)).toEqual(['brand', 'model']);
    expect(pathAttributes(TR.filter((a) => a.key !== 'model'))).toEqual([]);
    // Marka → seri → model: alanların sırası önemli değil.
    expect(pathAttributes(CARS).map((a) => a.key)).toEqual(['brand', 'series', 'model']);
  });
});

describe('decodeSearch / encodeSearch', () => {
  it('kategori sayfası: yol parçaları, alanlar, genel parametreler', () => {
    const state = decodeSearch({
      query: {
        q: ' temiz ',
        place: PLACE,
        min: '100.000',
        max: '250.000,50',
        safe: '1',
        photos: '1',
        seller: 'business',
        since: '7d',
        sort: 'priceAsc',
        page: '3',
        view: 'list',
        interpret: '0',
        yil_min: '2018',
        kilometre_max: '100.000',
        yakit: ['diesel', 'lpg,DIESEL', 'diesel'],
        hasar_kaydi_var: '0',
        donanim: 'abs',
      },
      segments: ['renault', 'clio'],
      categoryId: CAT,
      attributes: TR,
      ...tr,
    });
    expect(state).toEqual({
      q: 'temiz',
      categoryId: CAT,
      placeId: PLACE,
      priceMin: 10_000_000,
      priceMax: 25_000_050,
      safePay: true,
      photos: true,
      business: true,
      since: '7d',
      sort: 'priceAsc',
      page: 3,
      view: 'list',
      interpret: false,
      attributes: {
        year: { min: 2018 },
        km: { max: 100_000 },
        fuel: { values: ['diesel', 'lpg'] },
        damageRecord: { values: ['false'] },
        extras: { values: ['abs'] },
        brand: { values: ['renault'] },
        model: { values: ['renault-clio'] },
      },
    } satisfies SearchState);
    const encoded = encodeSearch(state!, { attributes: TR, ...tr });
    expect(encoded).toEqual({
      segments: ['renault', 'clio'],
      query: {
        q: 'temiz',
        place: PLACE,
        min: '100.000',
        max: '250.000,50',
        safe: '1',
        photos: '1',
        seller: 'business',
        since: '7d',
        yil_min: '2018',
        kilometre_max: '100000',
        yakit: ['diesel', 'lpg'],
        hasar_kaydi_var: '0',
        donanim: 'abs',
        sort: 'priceAsc',
        view: 'list',
        interpret: '0',
        page: '3',
      },
    });
  });

  it('marka sorguda tekse yola taşınır; birden çoksa sorguda kalır', () => {
    const one = decodeSearch({
      query: { marka: 'renault', model: 'renault-clio' },
      attributes: TR,
      ...tr,
    });
    expect(encodeSearch(one!, { attributes: TR, ...tr })).toEqual({
      segments: ['renault', 'clio'],
      query: {},
    });
    const many = decodeSearch({ query: { marka: 'renault,bmw' }, attributes: TR, ...tr });
    expect(encodeSearch(many!, { attributes: TR, ...tr })).toEqual({
      segments: [],
      query: { marka: ['renault', 'bmw'] },
    });
    // Önekli olmayan model değeri yola yazılmaz.
    const odd = decodeSearch({
      query: { marka: 'renault', model: 'clio' },
      attributes: TR,
      ...tr,
    });
    expect(encodeSearch(odd!, { attributes: TR, ...tr })).toEqual({
      segments: ['renault'],
      query: { model: 'clio' },
    });
  });

  it('marka, seri ve model yolda; eski marka/seri adresi aynı kalır', () => {
    const open = (segments: string[], query = {}) =>
      decodeSearch({ query, segments, attributes: CARS, ...tr });
    const write = (state: SearchState | null) => encodeSearch(state!, { attributes: CARS, ...tr });

    const model = open(['bmw', '3-series', '320i']);
    expect(model!.attributes).toEqual({
      brand: { values: ['bmw'] },
      series: { values: ['bmw-3-series'] },
      model: { values: ['bmw-3-series-320i'] },
    });
    expect(write(model)).toEqual({ segments: ['bmw', '3-series', '320i'], query: {} });

    const old = open(['renault', 'clio']);
    expect(old!.attributes).toEqual({
      brand: { values: ['renault'] },
      series: { values: ['renault-clio'] },
    });
    expect(write(old)).toEqual({ segments: ['renault', 'clio'], query: {} });
    expect(open(['bmw', '3-series', '320i', 'x'])).toBeNull();
  });

  it('üstü seçili olmayan seri ve model düşer', () => {
    const state = decodeSearch({
      query: { seri: 'bmw-3-series', model: 'bmw-3-series-320i', kilometre_max: '10' },
      attributes: CARS,
      ...tr,
    });
    expect(state!.attributes).toEqual({ km: { max: 10 } });
  });

  it('ters aralık düzelir', () => {
    const state = decodeSearch({
      query: { min: '500.000', max: '100.000', kilometre_min: '90000', kilometre_max: '10' },
      attributes: CARS,
      ...tr,
    });
    expect(state).toEqual({
      priceMin: 10_000_000,
      priceMax: 50_000_000,
      attributes: { km: { min: 10, max: 90_000 } },
    });
  });

  it('geçersiz değerler yok sayılır; çözülemeyen yol null', () => {
    expect(
      decodeSearch({
        query: {
          place: 'x',
          min: 'abc',
          max: '-5',
          safe: 'true',
          seller: 'x',
          since: '1y',
          sort: 'random',
          page: '201',
          view: 'x',
          yil_min: 'abc',
          yakit: '<script>',
          hasar_kaydi_var: 'evet',
          bilinmeyen: '1',
        },
        attributes: TR,
        ...tr,
      }),
    ).toEqual({ attributes: {} });
    expect(decodeSearch({ query: { page: '1' }, ...tr })).toEqual({ attributes: {} });
    expect(decodeSearch({ query: {}, segments: ['renault'], ...tr })).toBeNull();
    expect(
      decodeSearch({ query: {}, segments: ['a', 'b', 'c'], attributes: TR, ...tr }),
    ).toBeNull();
    expect(decodeSearch({ query: {}, segments: ['Renault'], attributes: TR, ...tr })).toBeNull();
  });

  it('Bulgarca: alan adları Latin harfle, avro biçimi', () => {
    const state = decodeSearch({
      query: { godina_min: '2015', min: '1 500,50' },
      segments: ['bmw'],
      attributes: BG,
      currency: 'EUR',
      locale: 'bg',
    });
    expect(state).toEqual({
      priceMin: 150_050,
      attributes: { year: { min: 2015 }, brand: { values: ['bmw'] } },
    });
    expect(encodeSearch(state!, { attributes: BG, currency: 'EUR', locale: 'bg' }).query).toEqual({
      min: '1500,50',
      godina_min: '2015',
    });
  });
});

describe('fotoğrafla arama', () => {
  it('kimlik adreste like, API sorgusunda similarTo; geçersiz kimlik yok sayılır', () => {
    const state = decodeSearch({ query: { like: PLACE }, ...tr })!;
    expect(state.like).toBe(PLACE);
    expect(encodeSearch(state, tr).query).toEqual({ like: PLACE });
    expect(apiQuery(state, 24).get('similarTo')).toBe(PLACE);
    expect(decodeSearch({ query: { like: 'x' }, ...tr })).not.toHaveProperty('like');
  });

  it('varsayılan sıra: metin ve fotoğrafta uygunluk, diğerlerinde en yeni', () => {
    expect(defaultSort({ like: PLACE })).toBe('recommended');
    expect(defaultSort({ q: 'clio' })).toBe('recommended');
    expect(defaultSort({})).toBe('newest');
  });
});

describe('görünüm', () => {
  it('table ve gallery okunur; açıkça seçilen her görünüm adrese yazılır', () => {
    for (const view of ['gallery', 'list', 'table'] as const) {
      const state = decodeSearch({ query: { view }, ...tr })!;
      expect(state.view).toBe(view);
      expect(encodeSearch(state, tr).query.view).toBe(view);
    }
    expect(encodeSearch({ attributes: {} }, tr).query).not.toHaveProperty('view');
  });

  it('varsayılan: sütun varsa tablo, yoksa galeri', () => {
    expect(defaultView([{ key: 'km' }])).toBe('table');
    expect(defaultView([])).toBe('gallery');
    expect(defaultView(undefined)).toBe('gallery');
  });
});

describe('boya/değişen çipleri', () => {
  it("adreste norep/nopaint, API'de noReplaced/noPaint", () => {
    const state = decodeSearch({ query: { norep: '1', nopaint: '1' }, ...tr })!;
    expect(state).toMatchObject({ noReplaced: true, noPaint: true });
    expect(encodeSearch(state, tr).query).toMatchObject({ norep: '1', nopaint: '1' });
    const api = apiQuery(state, 24);
    expect(api.get('noReplaced')).toBe('true');
    expect(api.get('noPaint')).toBe('true');
    expect(decodeSearch({ query: { norep: 'evet' }, ...tr })).toEqual({ attributes: {} });
  });
});

describe('apiQuery', () => {
  it('API adlarıyla; alan süzgeci yalnızca kategoriyle; konumsuz yakınlık yok sayılır', () => {
    const state: SearchState = {
      q: 'clio',
      categoryId: CAT,
      priceMax: 500,
      safePay: true,
      business: false,
      photos: true,
      since: '24h',
      sort: 'nearest',
      page: 2,
      interpret: false,
      attributes: { brand: { values: ['renault', 'bmw'] }, km: { min: 1, max: 9 } },
    };
    expect(Object.fromEntries(apiQuery(state, 24))).toEqual({
      q: 'clio',
      category: CAT,
      priceMax: '500',
      safePay: 'true',
      photos: 'true',
      business: 'false',
      since: '24h',
      page: '2',
      size: '24',
      interpret: 'false',
      'a.brand': 'renault,bmw',
      'a.km.min': '1',
      'a.km.max': '9',
    });
    expect(apiQuery({ placeId: PLACE, sort: 'nearest', attributes: {} }, 24).get('sort')).toBe(
      'nearest',
    );
    expect(apiQuery({ attributes: { brand: { values: ['x'] } } }, 24).has('a.brand')).toBe(false);
  });

  it("yalnızca mağazalar: adreste store=1, API'de store=true", () => {
    const state = decodeSearch({ query: { store: '1' }, ...tr });
    expect(state).toEqual({ store: true, attributes: {} });
    expect(encodeSearch(state!, { ...tr }).query).toMatchObject({ store: '1' });
    expect(apiQuery(state!, 24).get('store')).toBe('true');
    expect(decodeSearch({ query: { store: 'true' }, ...tr })).toEqual({ attributes: {} });
  });
});

describe('kayıtlı arama', () => {
  it('durumdan süzgeçler ve süzgeçlerden açılış adresi', () => {
    const state: SearchState = {
      q: 'clio',
      categoryId: CAT,
      placeId: PLACE,
      priceMin: 100,
      safePay: true,
      business: true,
      photos: true,
      since: '7d',
      sort: 'nearest',
      page: 3,
      view: 'list',
      attributes: { brand: { values: ['renault'] }, km: { max: 5 }, fuel: {} },
    };
    const filters = savedFilters(state);
    expect(filters).toEqual({
      q: 'clio',
      placeId: PLACE,
      priceMin: 100,
      safePay: true,
      business: true,
      photos: true,
      attributes: { brand: { values: ['renault'] }, km: { max: 5 } },
    });
    expect(savedFilters({ sort: 'newest', attributes: { brand: { values: ['x'] } } })).toEqual({
      sort: 'newest',
    });
    expect(savedFilters({ sort: 'popular', attributes: {} })).toEqual({ sort: 'popular' });
    const query = savedSearchQuery(CAT, filters, 'TRY', 'tr');
    expect(query).toEqual({
      q: 'clio',
      place: PLACE,
      min: '1',
      safe: '1',
      photos: '1',
      seller: 'business',
      category: CAT,
      'a.brand': 'renault',
      'a.km.max': '5',
    });
    expect(apiAttributeFilters(query)).toEqual({
      brand: { values: ['renault'] },
      km: { max: 5 },
    });
    expect(
      apiAttributeFilters({ 'a.x': '<b>', 'a.y.min': 'abc', 'a.b': 'true', other: '1' }),
    ).toEqual({ x: {}, y: {}, b: { values: ['true'] } });
    expect(savedSearchQuery(null, {}, 'TRY', 'tr')).toEqual({});
  });

  it('haritada çizilen alan adreste, istekte ve kayıtlı aramada; seçilen yer alanı bırakır', () => {
    const drawn = '41.01_29.03_40.9_29.1_41_29.2';
    const state = decodeSearch({ query: { draw: drawn }, ...tr })!;
    expect(state).toEqual({ drawn, attributes: {} });
    expect(encodeSearch(state, tr).query).toEqual({ draw: drawn });
    expect(apiQuery(state, 24).get('drawn')).toBe(drawn);
    expect(savedFilters(state)).toEqual({ drawn });
    expect(savedSearchQuery(null, { drawn }, 'TRY', 'tr')).toEqual({ draw: drawn });
    expect(decodeSearch({ query: { draw: drawn, place: PLACE }, ...tr })).toEqual({
      placeId: PLACE,
      attributes: {},
    });
    expect(decodeSearch({ query: { draw: '41_29' }, ...tr })).toEqual({ attributes: {} });
  });

  it('kayıtlı arama mağaza ve çip süzgeçlerini korur', () => {
    const chips = {
      store: true,
      freeShipping: true,
      topRated: true,
      fast: true,
      noReplaced: true,
      noPaint: true,
    } as const;
    expect(savedFilters({ ...chips, attributes: {} })).toEqual(chips);
    expect(savedSearchQuery(null, chips, 'TRY', 'tr')).toEqual({
      store: '1',
      free: '1',
      top: '1',
      fast: '1',
      norep: '1',
      nopaint: '1',
    });
  });
});

describe('mağaza çipleri (giydirme d1)', () => {
  it('adres, durum ve API sorgusu birbirini tutar', () => {
    const options = { currency: 'TRY', locale: 'tr' } as const;
    const query = { store: '1', free: '1', top: '1', fast: '1' };
    const state = decodeSearch({ query, ...options })!;
    expect(state).toEqual({
      store: true,
      freeShipping: true,
      topRated: true,
      fast: true,
      attributes: {},
    });
    expect(encodeSearch(state, options).query).toEqual(query);
    expect(Object.fromEntries(apiQuery(state, 24))).toEqual({
      store: 'true',
      freeShipping: 'true',
      topRated: 'true',
      fast: 'true',
      size: '24',
    });
  });
  it('çok satanlar ve fiyatı düşenler yalnızca mağaza süzgeciyle', () => {
    const options = { currency: 'TRY', locale: 'tr' } as const;
    const query = { store: '1', drop: '1', sort: 'bestselling' };
    const state = decodeSearch({ query, ...options })!;
    expect(state).toEqual({
      store: true,
      priceDrop: true,
      sort: 'bestselling',
      attributes: {},
    });
    expect(encodeSearch(state, options).query).toEqual(query);
    expect(Object.fromEntries(apiQuery(state, 24))).toEqual({
      store: 'true',
      priceDrop: 'true',
      sort: 'bestselling',
      size: '24',
    });
    // Mağaza süzgeci yoksa API reddeder: adres ve sorgu onları taşımaz.
    expect(decodeSearch({ query: { drop: '1', sort: 'bestselling' }, ...options })).toEqual({
      attributes: {},
    });
    const { store: _, ...open } = state;
    expect(Object.fromEntries(apiQuery(open, 24))).toEqual({ size: '24' });
    // Kayıtlı arama yeni ilan bildirir: geçici raf ve sıralaması kaydedilmez.
    expect(savedFilters(state)).toEqual({ store: true });
  });

  it('mağaza bölümü yalnızca mağaza süzgeciyle ve bilinen adla; kayıtlı aramada kalır', () => {
    const options = { currency: 'TRY', locale: 'tr' } as const;
    const query = { store: '1', dept: 'women' };
    const state = decodeSearch({ query, ...options })!;
    expect(state).toEqual({ store: true, department: 'women', attributes: {} });
    expect(encodeSearch(state, options).query).toEqual(query);
    expect(Object.fromEntries(apiQuery(state, 24))).toEqual({
      store: 'true',
      department: 'women',
      size: '24',
    });
    expect(savedFilters(state)).toEqual({ store: true, department: 'women' });
    expect(decodeSearch({ query: { dept: 'women' }, ...options })).toEqual({ attributes: {} });
    expect(decodeSearch({ query: { store: '1', dept: 'yok' }, ...options })).toEqual({
      store: true,
      attributes: {},
    });
    // Kategori sayfasında bölüm yok: kategori zaten daha dar.
    expect(decodeSearch({ query, categoryId: 'c', ...options })).toEqual({
      categoryId: 'c',
      store: true,
      attributes: {},
    });
  });
});
