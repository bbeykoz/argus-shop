import type { estypes } from '@elastic/elasticsearch';
import {
  buildBucketsQuery,
  buildRangeStatsQuery,
  buildSearchQuery,
  cursorOrigin,
  decodeCursor,
  distributionEdges,
  encodeCursor,
  InvalidCursorError,
  readSearchResponse,
  type CardSource,
  type QueryPlan,
} from './search-query.js';
import { searchQuerySchema } from './search.schemas.js';

const CAT = '0b6c2a5e-3f1d-4c3b-9a7e-1f2d3c4b5a69';
const plan = (query: Record<string, string>, extra: Partial<QueryPlan> = {}): QueryPlan => {
  const params = searchQuerySchema.parse(query);
  return {
    params,
    text: params.q ?? null,
    placeId: params.place ?? null,
    origin: params.near ?? null,
    attributes: [],
    childCategories: [],
    ...extra,
  };
};
const ATTRS: QueryPlan['attributes'] = [
  { key: 'brand', type: 'SELECT' },
  { key: 'km', type: 'NUMBER' },
  { key: 'damageRecord', type: 'BOOLEAN' },
  { key: 'extras', type: 'MULTISELECT' },
  { key: 'firstReg', type: 'DATE' },
];

describe('fotoğrafla arama', () => {
  const similarTo = [1, -2, 3];

  it('benzerlik süzgeçlerin içinde aranır; sıra yalnızca benzerliktir', () => {
    const built = buildSearchQuery(
      plan({ q: 'ceket', category: CAT, safePay: 'true' }, { similarTo }),
    );
    expect(built.sortKey).toBe('recommended');
    expect(built.origin).toBeUndefined();
    const must = built.request.query!.bool!.must as estypes.QueryDslQueryContainer[];
    expect(must).toHaveLength(1);
    const knn = must[0]!.knn!;
    expect(knn).toMatchObject({ field: 'coverVector', query_vector: similarTo });
    const inside = JSON.stringify(knn.filter);
    expect(inside).toContain(CAT);
    expect(inside).toContain('"query":"ceket"');
    expect(inside).toContain('safePayment');
  });

  it('metinsiz de varsayılan sıra benzerliktir; seçilen sıra geçerli kalır', () => {
    expect(buildSearchQuery(plan({}, { similarTo })).sortKey).toBe('recommended');
    expect(buildSearchQuery(plan({ sort: 'priceAsc' }, { similarTo })).sortKey).toBe('priceAsc');
  });
});

describe('haritada çizilen alan', () => {
  const filters = (placeIds: string[]) =>
    JSON.stringify(buildSearchQuery(plan({}, { placeIds })).request.query);

  it('yalnızca alandaki ilçelerin ilanları; ilçe yoksa sonuç yok', () => {
    expect(filters(['kad', 'sis'])).toContain('{"terms":{"placePath":["kad","sis"]}}');
    expect(filters([])).toContain('{"terms":{"placePath":[]}}');
  });
});

describe('ilan numarasıyla arama', () => {
  const must = (q: string) =>
    buildSearchQuery(plan({ q, sort: 'newest' })).request.query!.bool!
      .must as estypes.QueryDslQueryContainer[];

  it.each(['10000042', '#10000042'])('%s ilan numarasını da arar', (q) => {
    const [clause] = must(q);
    expect(clause!.bool!.minimum_should_match).toBe(1);
    expect((clause!.bool!.should as unknown[])[0]).toEqual({
      term: { number: { value: '10000042', boost: 100 } },
    });
  });

  it.each(['1000', 'clio 10000042', '05321234567'])('%s yalnızca metindir', (q) => {
    expect(JSON.stringify(must(q))).not.toContain('"number"');
  });
});

describe('buildSearchQuery', () => {
  it('metinsiz: en yeni sırası, puanlama yok, ilk sayfa', () => {
    const built = buildSearchQuery(plan({}));
    expect(built).toMatchObject({ from: 0, size: 24, sortKey: 'newest' });
    expect(built.request.query).toEqual({ bool: { filter: [] } });
    expect(built.request.sort).toEqual([{ publishedAt: 'desc' }, { id: 'asc' }]);
    expect(built.request.post_filter).toBeUndefined();
    expect(built.request.track_total_hits).toBe(10_000);
    expect(Object.keys(built.request.aggs!)).toEqual(['price']);
  });

  it('önerilen sıralamada yenilik çapası imleçle taşınır (sayfa sınırında tekrar yok)', () => {
    const now = new Date('2026-12-10T12:00:00.000Z');
    const first = buildSearchQuery(plan({ q: 'clio' }), now);
    expect(first.origin).toBe(now.getTime());
    const origin = (built: typeof first) =>
      JSON.stringify(built.request.query).match(/"origin":"([^"]+)"/)?.[1];
    expect(origin(first)).toBe('2026-12-10T12:00:00.000Z');
    // Sonraki sayfa dakikalar sonra istense de ilk sayfanın çapasıyla puanlanır.
    const cursor = encodeCursor('recommended', [0.7, 1, 'a'], first.origin);
    const later = new Date(now.getTime() + 5 * 60_000);
    const second = buildSearchQuery(plan({ q: 'clio', cursor }), later);
    expect(second.origin).toBe(now.getTime());
    expect(origin(second)).toBe('2026-12-10T12:00:00.000Z');
    // Çapasız eski imleç ve bozuk çapa: şimdi.
    const legacy = buildSearchQuery(
      plan({ q: 'clio', cursor: encodeCursor('recommended', [0.7, 1, 'a']) }),
      later,
    );
    expect(legacy.origin).toBe(later.getTime());
    expect(cursorOrigin(encodeCursor('recommended', [1], -5))).toBeNull();
    expect(cursorOrigin('bozuk')).toBeNull();
    // Diğer sıralamalarda çapa yok.
    expect(buildSearchQuery(plan({}), now).origin).toBeUndefined();
  });

  it('metinli: önerilen sıra, yenilik ve fotoğraf puanı, yazım toleransı', () => {
    const built = buildSearchQuery(plan({ q: 'clio' }));
    expect(built.sortKey).toBe('recommended');
    const score = (built.request.query as { function_score: estypes.QueryDslFunctionScoreQuery })
      .function_score;
    expect(score).toMatchObject({ score_mode: 'sum', boost_mode: 'multiply' });
    expect(score.functions).toHaveLength(3);
    const text = JSON.stringify(score.query);
    expect(text).toContain('"type":"cross_fields"');
    expect(text).toContain('"fuzziness":"AUTO:4,7"');
    expect(built.request.sort).toEqual([
      { _score: { order: 'desc' } },
      { publishedAt: 'desc' },
      { id: 'asc' },
    ]);
  });

  it('süzgeçler: kategori, yer, yarıçap, anahtarlar, tarih', () => {
    const built = buildSearchQuery(
      plan(
        {
          category: CAT,
          near: '41,29',
          radiusKm: '10',
          safePay: 'true',
          business: 'false',
          photos: 'true',
          since: '24h',
        },
        { placeId: 'p1' },
      ),
    );
    expect((built.request.query as { bool: { filter: unknown[] } }).bool.filter).toEqual([
      { term: { categoryPath: CAT } },
      { term: { placePath: 'p1' } },
      { geo_distance: { distance: '10km', location: { lat: 41, lon: 29 } } },
      { term: { safePayment: true } },
      { term: { sellerBusiness: false } },
      { range: { photoCount: { gte: 1 } } },
      { range: { publishedAt: { gte: 'now-24h/m' } } },
    ]);
    const after = buildSearchQuery(
      plan({}, { publishedAfter: new Date('2026-12-01T09:00:00.000Z') }),
    );
    expect((after.request.query as { bool: { filter: unknown[] } }).bool.filter).toEqual([
      { range: { publishedAt: { gt: '2026-12-01T09:00:00.000Z' } } },
    ]);
    // Boya/değişen çipleri (giydirme b2): parça bilgisi olan ilanlarda.
    const body = buildSearchQuery(plan({ noReplaced: 'true', noPaint: 'true' }));
    expect((body.request.query as { bool: { filter: unknown[] } }).bool.filter).toEqual([
      { term: { bodyKnown: true } },
      { term: { bodyReplaced: false } },
      { term: { bodyPainted: false } },
    ]);
    // Mağaza çipleri (giydirme d1): kargo bedava belgeden; satıcı kümesi sunucuda hesaplanır.
    const shop = buildSearchQuery(plan({ freeShipping: 'true' }, { sellerIds: ['s1', 's2'] }));
    expect((shop.request.query as { bool: { filter: unknown[] } }).bool.filter).toEqual([
      { term: { freeShipping: true } },
      { terms: { sellerId: ['s1', 's2'] } },
    ]);
    const none = buildSearchQuery(plan({}, { sellerIds: [] }));
    expect((none.request.query as { bool: { filter: unknown[] } }).bool.filter).toEqual([
      { terms: { sellerId: [] } },
    ]);
    // `safePay=false` ve `photos=false` süzgeç değildir.
    const off = buildSearchQuery(plan({ safePay: 'false', photos: 'false' }));
    expect((off.request.query as { bool: { filter: unknown[] } }).bool.filter).toEqual([]);
  });

  it('alan süzgeçleri sonuçlara uygulanır; her sayım kendi süzgeci hariç', () => {
    const built = buildSearchQuery(
      plan(
        {
          category: CAT,
          priceMax: '500',
          'a.brand': 'bmw,audi',
          'a.km.min': '1000',
          'a.damageRecord': 'false',
          'a.extras': 'abs',
          'a.firstReg.min': '2020',
          'a.unknown': 'x',
          'a.km': 'ignored',
        },
        { attributes: ATTRS, childCategories: ['c1', 'c2'] },
      ),
    );
    const brand = { terms: { 'attrs.k_brand': ['bmw', 'audi'] } };
    const km = { range: { 'attrs.n_km': { gte: 1000 } } };
    const damage = { term: { 'attrs.b_damageRecord': false } };
    const extras = { terms: { 'attrs.k_extras': ['abs'] } };
    const price = { range: { priceMinor: { lte: 500 } } };
    expect(built.request.post_filter).toEqual({
      bool: { filter: [price, brand, km, damage, extras] },
    });
    const aggs = built.request.aggs!;
    expect(Object.keys(aggs)).toEqual([
      'price',
      'cat',
      'a_brand',
      'a_km',
      'a_damageRecord',
      'a_extras',
    ]);
    expect(aggs.price!.filter).toEqual({ bool: { filter: [brand, km, damage, extras] } });
    expect(aggs.a_brand!.filter).toEqual({ bool: { filter: [price, km, damage, extras] } });
    expect(aggs.a_brand!.aggs).toEqual({
      inner: { terms: { field: 'attrs.k_brand', size: 200 } },
    });
    expect(aggs.a_km!.aggs).toEqual({ inner: { stats: { field: 'attrs.n_km' } } });
    expect(aggs.cat).toEqual({
      filter: { bool: { filter: [price, brand, km, damage, extras] } },
      aggs: {
        terms: { terms: { field: 'categoryPath', include: ['c1', 'c2'], size: 2 } },
      },
    });
  });

  it('kategorisiz alan süzgeci ve geçersiz evet/hayır yok sayılır', () => {
    expect(buildSearchQuery(plan({ 'a.brand': 'bmw' })).request.post_filter).toBeUndefined();
    const built = buildSearchQuery(
      plan({ 'a.damageRecord': 'maybe', 'a.brand': ',' }, { attributes: ATTRS }),
    );
    expect(built.request.post_filter).toBeUndefined();
  });

  it('mağaza rafları: çok satanlarda satışı olan, fiyatı düşende süresi geçmeyen', () => {
    const filters = (query: Record<string, string>) =>
      (buildSearchQuery(plan(query)).request.query as { bool: { filter: unknown[] } }).bool.filter;
    expect(filters({ store: 'true', sort: 'bestselling' })).toContainEqual({
      range: { soldCount: { gte: 1 } },
    });
    expect(filters({ store: 'true', priceDrop: 'true' })).toContainEqual({
      range: { dropUntil: { gt: 'now' } },
    });
    expect(JSON.stringify(filters({ store: 'true' }))).not.toMatch(/soldCount|dropUntil/);
  });

  it('mağaza bölümü: kategorilerinden biri yeter; kategorisi kalmayan bölüm boş döner', () => {
    const filters = (includedCategories?: string[]) =>
      (
        buildSearchQuery(plan({ store: 'true' }, includedCategories ? { includedCategories } : {}))
          .request.query as { bool: { filter: unknown[] } }
      ).bool.filter;
    expect(filters(['c1', 'c2'])).toContainEqual({ terms: { categoryPath: ['c1', 'c2'] } });
    expect(filters([])).toContainEqual({ terms: { categoryPath: [] } });
    expect(JSON.stringify(filters())).not.toContain('categoryPath');
  });

  it('sıralamalar', () => {
    const sort = (query: Record<string, string>, extra: Partial<QueryPlan> = {}) =>
      buildSearchQuery(plan(query, extra)).request.sort;
    expect(sort({ sort: 'priceAsc' })).toEqual([
      { priceMinor: { order: 'asc', missing: '_last' } },
      { id: 'asc' },
    ]);
    expect(sort({ sort: 'priceDesc' })).toEqual([
      { priceMinor: { order: 'desc', missing: '_last' } },
      { id: 'asc' },
    ]);
    // Popüler: favori sayısı, eşitlikte en yeni (giydirme a). Eşlemesi henüz olmayan eski dizinde
    // (yeniden kurulum sürerken) sorgu hata vermesin diye alan türü bildirilir.
    expect(sort({ sort: 'popular' })).toEqual([
      { favoriteCount: { order: 'desc', missing: '_last', unmapped_type: 'integer' } },
      { publishedAt: 'desc' },
      { id: 'asc' },
    ]);
    expect(sort({ sort: 'fastest' })).toEqual([
      { deliverySeconds: { order: 'asc', missing: '_last', unmapped_type: 'integer' } },
      { publishedAt: 'desc' },
      { id: 'asc' },
    ]);
    // Çok satanlar (giydirme d3): satış adedi, eşitlikte en yeni.
    expect(sort({ sort: 'bestselling', store: 'true' })).toEqual([
      { soldCount: { order: 'desc', missing: '_last', unmapped_type: 'integer' } },
      { publishedAt: 'desc' },
      { id: 'asc' },
    ]);
    expect(sort({ sort: 'nearest', near: '42.5,27.4' })).toEqual([
      { _geo_distance: { location: { lat: 42.5, lon: 27.4 }, order: 'asc', unit: 'km' } },
      { id: 'asc' },
    ]);
    // Merkezi bilinmeyen yer: en yeni.
    expect(sort({ sort: 'nearest', place: CAT })).toEqual([{ publishedAt: 'desc' }, { id: 'asc' }]);
    expect(sort({ sort: 'attr:km:desc' }, { attributes: ATTRS })).toEqual([
      { 'attrs.n_km': { order: 'desc', missing: '_last', unmapped_type: 'double' } },
      { id: 'asc' },
    ]);
    // Sayı olmayan veya şemada olmayan alan: en yeni.
    expect(sort({ sort: 'attr:brand:asc' }, { attributes: ATTRS })).toEqual([
      { publishedAt: 'desc' },
      { id: 'asc' },
    ]);
    expect(sort({ q: 'x', sort: 'newest' })).toEqual([{ publishedAt: 'desc' }, { id: 'asc' }]);
  });

  it('sayfa ve imleç', () => {
    expect(buildSearchQuery(plan({ page: '3', size: '10' }))).toMatchObject({ from: 20, size: 10 });
    const cursor = encodeCursor('newest', ['2026-12-01T00:00:00.000Z', 'abc']);
    const built = buildSearchQuery(plan({ page: '3', cursor }));
    expect(built.from).toBe(0);
    expect(built.request.search_after).toEqual(['2026-12-01T00:00:00.000Z', 'abc']);
    // Başka sıralamanın imleci geçersiz.
    expect(() => buildSearchQuery(plan({ sort: 'priceAsc', cursor }))).toThrow(InvalidCursorError);
  });

  it('imleç çözümü', () => {
    const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
    expect(decodeCursor(encodeCursor('newest', [1, 'a', null, true]), 'newest')).toEqual([
      1,
      'a',
      null,
      true,
    ]);
    for (const bad of [
      'not-json',
      encode(null),
      encode({ s: 'newest', v: [] }),
      encode({ s: 'newest', v: [1, 2, 3, 4, 5] }),
      encode({ s: 'newest', v: [{ x: 1 }] }),
      encode({ s: 'newest', v: 'a' }),
    ]) {
      expect(decodeCursor(bad, 'newest')).toBeNull();
    }
  });
});

describe('dağılım', () => {
  const filtersOf = (query: Record<string, string>) =>
    plan({ category: CAT, ...query }, { attributes: ATTRS });

  it('kendi süzgeci sayılmaz, diğerleri sayılır; toplam bütün süzgeçlerle', () => {
    const p = filtersOf({ 'a.brand': 'bmw', 'a.km.max': '100000', priceMax: '5000' });
    const range = buildRangeStatsQuery(p, 'km')!;
    const brand = { terms: { 'attrs.k_brand': ['bmw'] } };
    const km = { range: { 'attrs.n_km': { lte: 100_000 } } };
    const price = { range: { priceMinor: { lte: 5000 } } };
    expect(range.size).toBe(0);
    expect(range.post_filter).toEqual({ bool: { filter: [price, brand, km] } });
    expect(range.aggs!.own!.filter).toEqual({ bool: { filter: [price, brand] } });
    expect(range.track_total_hits).toBe(10_000);

    const buckets = buildBucketsQuery(p, 'km', [0, 50_000, 100_000]);
    expect(buckets.aggs!.own!.filter).toEqual({ bool: { filter: [price, brand] } });
    expect(buckets.aggs!.own!.aggs!.ranges).toEqual({
      range: {
        field: 'attrs.n_km',
        keyed: false,
        ranges: [{ from: 0, to: 50_000 }, { from: 50_000 }],
      },
    });
    expect(buildRangeStatsQuery(p, 'price')!.aggs!.own!.filter).toEqual({
      bool: { filter: [brand, km] },
    });
  });

  it('aralığı olmayan alan: null', () => {
    expect(buildRangeStatsQuery(filtersOf({}), 'brand')).toBeNull();
    expect(buildRangeStatsQuery(filtersOf({}), 'yok')).toBeNull();
  });

  it('aralık kenarları yuvarlak, en çok 24 aralık; uçuk değer çubukları ezmez', () => {
    expect(distributionEdges({ min: 12, max: 238_000, high: 238_000 })).toEqual(
      Array.from({ length: 25 }, (_, i) => i * 10_000),
    );
    // Yıl: tam sayıdan küçük adım yok.
    expect(distributionEdges({ min: 2019, max: 2022, high: 2022 })).toEqual([
      2019, 2020, 2021, 2022, 2023,
    ]);
    // Tek değer: tek aralık.
    expect(distributionEdges({ min: 5, max: 5, high: 5 })).toEqual([5, 6]);
    // Ondalıklı alan (ör. boy, metre).
    expect(distributionEdges({ min: 4.2, max: 5.9, high: 5.9 })[0]).toBe(4.2);
    // Değerlerin %98'i 100'ün altında: son aralık en büyüğe kadar uzar.
    const edges = distributionEdges({ min: 0, max: 1_000_000, high: 96 });
    expect(edges.length).toBeLessThanOrEqual(25);
    expect(edges.at(-2)).toBeLessThanOrEqual(100);
    expect(edges.at(-1)).toBe(1_000_000);
  });
});

describe('readSearchResponse', () => {
  const hit = (id: string): estypes.SearchHit<CardSource> => ({
    _index: 'i',
    _id: id,
    _source: {
      id,
      title: id,
      priceMinor: 100,
      currency: 'TRY',
      coverKey: null,
      sellerId: 'seller',
      placeId: null,
      safePayment: false,
      publishedAt: null,
      categoryId: CAT,
      urgentUntil: null,
      boldUntil: null,
      frameUntil: null,
      storeSlug: null,
      storeName: null,
      storeUntil: null,
    },
    sort: ['2026-12-01', id],
  });
  const response = (
    hits: estypes.SearchHit<CardSource>[],
    total: estypes.SearchTotalHits | number,
    aggregations: Record<string, unknown> = {},
  ) =>
    ({
      took: 1,
      timed_out: false,
      _shards: { total: 1, successful: 1, failed: 0 },
      hits: { total, hits },
      aggregations,
    }) as unknown as estypes.SearchResponse<CardSource>;

  it('toplam, sonraki imleç ve sayımlar', () => {
    const p = plan({ size: '2' }, { attributes: ATTRS });
    const built = buildSearchQuery(p);
    const result = readSearchResponse(
      p,
      built,
      response(
        [hit('a'), hit('b')],
        { value: 5, relation: 'eq' },
        {
          price: { doc_count: 5, stats: { min: 10, max: 90 } },
          cat: { doc_count: 5, terms: { buckets: [{ key: 'c1', doc_count: 3 }] } },
          a_brand: { doc_count: 5, inner: { buckets: [{ key: 'bmw', doc_count: 2 }] } },
          a_km: { doc_count: 5, inner: { min: 0, max: 1000 } },
          a_damageRecord: {
            doc_count: 5,
            inner: { buckets: [{ key: 0, key_as_string: 'false', doc_count: 4 }] },
          },
        },
      ),
    );
    expect(result.total).toEqual({ value: 5, exact: true });
    expect(result.hits.map((h) => h.id)).toEqual(['a', 'b']);
    expect(decodeCursor(result.nextCursor!, 'newest')).toEqual(['2026-12-01', 'b']);
    expect(result.categories).toEqual(new Map([['c1', 3]]));
    expect(result.price).toEqual({ kind: 'stats', min: 10, max: 90 });
    expect(result.attributes).toEqual(
      new Map<string, unknown>([
        ['brand', { kind: 'terms', buckets: [{ value: 'bmw', count: 2 }] }],
        ['km', { kind: 'stats', min: 0, max: 1000 }],
        ['damageRecord', { kind: 'terms', buckets: [{ value: 'false', count: 4 }] }],
      ]),
    );
  });

  it('hedef kategori sayımı yalnızca istenince', () => {
    const p = plan({ q: 'telefon', priceMax: '100' }, { focus: true });
    const built = buildSearchQuery(p);
    // Seçilen süzgeçler dağılıma da uygulanır.
    expect(built.request.aggs?.focus).toEqual({
      filter: { bool: { filter: [{ range: { priceMinor: { lte: 100 } } }] } },
      aggs: { terms: { terms: { field: 'categoryPath', size: 100 } } },
    });
    const answer = response([hit('a')], 1, {
      focus: { doc_count: 4, terms: { buckets: [{ key: 'c1', doc_count: 3 }] } },
    });
    expect(readSearchResponse(p, built, answer).focus).toEqual({
      total: 4,
      counts: new Map([['c1', 3]]),
    });
    const plain = plan({ q: 'telefon' });
    expect(buildSearchQuery(plain).request.aggs).not.toHaveProperty('focus');
    expect(readSearchResponse(plain, buildSearchQuery(plain), answer)).not.toHaveProperty('focus');
  });

  it('son sayfada imleç yok; kesin olmayan toplamda var', () => {
    const p = plan({ size: '2', page: '2' });
    const built = buildSearchQuery(p);
    const last = readSearchResponse(p, built, response([hit('c'), hit('d')], 4));
    expect(last).toMatchObject({ total: { value: 4, exact: true }, nextCursor: null });
    const short = readSearchResponse(p, built, response([hit('c')], 10));
    expect(short.nextCursor).toBeNull();
    const many = readSearchResponse(
      p,
      built,
      response([hit('c'), hit('d')], { value: 10_000, relation: 'gte' }),
    );
    expect(many.total).toEqual({ value: 10_000, exact: false });
    expect(many.nextCursor).not.toBeNull();
    expect(readSearchResponse(p, built, response([], { value: 0, relation: 'eq' }))).toMatchObject({
      price: { min: null, max: null },
      categories: new Map(),
    });
  });
});
