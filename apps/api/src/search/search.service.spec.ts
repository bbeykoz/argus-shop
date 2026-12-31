import type { estypes } from '@elastic/elasticsearch';
import { applyMarketOverrides, STORE_SHELF_EXCLUDED_ROOTS } from '@argus/config';
import { HttpStatus } from '@nestjs/common';
import { rejection } from '../../test/kyc-helpers.js';
import type { CatalogService, FacetSchema } from '../catalog/catalog.service.js';
import type { PlacesService, PlaceRow } from '../places/places.service.js';
import type { PhotoSearchService } from '../photo-search/photo-search.service.js';
import type { StorageService } from '../storage/storage.service.js';
import type { SearchIndexService } from './search-index.service.js';
import { encodeCursor } from './search-query.js';
import { searchQuerySchema } from './search.schemas.js';
import { SearchService } from './search.service.js';

const CAT = '0b6c2a5e-3f1d-4c3b-9a7e-1f2d3c4b5a69';
const PLACE = '1b6c2a5e-3f1d-4c3b-9a7e-1f2d3c4b5a69';

const row = (id: string, name: string, parentId: string | null = null): PlaceRow => ({
  id,
  code: id,
  parentId,
  level: parentId ? 2 : 1,
  name,
  nameLatin: name,
  lat: 41,
  lng: 29,
});
const PLACES = [row('ist', 'İstanbul'), row('kad', 'Kadıköy', 'ist'), row(PLACE, 'Rize')];

const source = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  title: `Renault Clio ${id}`,
  priceMinor: 50_000_000,
  currency: 'TRY',
  coverKey: 'public/listings/x/p1',
  placeId: 'kad',
  safePayment: true,
  publishedAt: '2026-12-01T00:00:00.000Z',
  categoryId: CAT,
  ...extra,
});

const FUTURE = '2999-01-01T00:00:00.000Z';
const PAST = '2000-01-01T00:00:00.000Z';

const DELIVERY = { instant: true, medianSeconds: 38 };
const GAME = { value: 'valorant', name: 'Valorant', imageUrl: null };
const SELLER = { name: 'Deniz K.', rating: 4.8, reviewCount: 12, sales: 40, level: null };

function setup(options: { promotedFails?: boolean } = {}) {
  const search = vi.fn(async (request: estypes.SearchRequest) => {
    // Öne çıkanlar sorgusu: sayım yok.
    if (request.track_total_hits === false) {
      if (options.promotedFails) throw new Error('es down');
      return {
        hits: {
          hits: [
            { _source: source('p', { urgentUntil: FUTURE, boldUntil: PAST, frameUntil: null }) },
          ],
        },
      };
    }
    if (request.query && 'match_bool_prefix' in request.query) {
      return {
        hits: {
          hits: [
            { _source: { title: 'Renault Clio' } },
            { _source: { title: 'renault  clio ' } },
            { _source: { title: 'Renault Megane' } },
          ],
        },
      };
    }
    return {
      hits: {
        total: { value: 2, relation: 'eq' },
        hits: [
          {
            _source: source('a', {
              photoKeys: ['public/listings/x/p1', 'public/listings/x/p2'],
              attrs: { k_brand: 'renault', n_km: 12_000, k_color: 'mavi', b_damage: false },
            }),
            sort: [1, 'a'],
          },
          {
            _source: source('b', { priceMinor: null, coverKey: null, placeId: null }),
            sort: [1, 'b'],
          },
        ],
      },
      aggregations: {
        price: { stats: { min: 1, max: 9 } },
        cat: {
          terms: {
            buckets: [
              { key: 'c1', doc_count: 2 },
              { key: 'c2', doc_count: 0 },
            ],
          },
        },
        a_brand: {
          inner: {
            buckets: [
              { key: 'renault', doc_count: 2 },
              { key: 'ghost', doc_count: 1 },
            ],
          },
        },
        a_km: { inner: { min: 10, max: 20 } },
        focus: {
          doc_count: 2,
          terms: {
            buckets: [
              { key: 'v', doc_count: 2 },
              { key: 'c1', doc_count: 2 },
            ],
          },
        },
      },
    };
  });
  const index = {
    client: { search },
    alias: (market: string) => `argus-listings-${market.toLowerCase()}`,
  } as unknown as SearchIndexService;
  const facets: FacetSchema = {
    attributes: [
      { key: 'brand', type: 'SELECT', name: 'Marka', unit: null, dependsOn: null },
      { key: 'km', type: 'NUMBER', name: 'KM', unit: 'km', dependsOn: null },
      { key: 'color', type: 'SELECT', name: 'Renk', unit: null, dependsOn: null },
    ],
    labels: vi.fn(async () => new Map([['brand', new Map([['renault', 'Renault']])]])),
  };
  const catalog = {
    facetSchema: vi.fn(async () => facets),
    categoryKeys: vi.fn(async () => ['vehicles', 'vehicles.cars']),
    idsByKeys: vi.fn(async (_market: string, keys: readonly string[]) => [...keys]),
    keysById: vi.fn(async () => new Map<string, string>()),
    optionLabels: vi.fn(async () => new Map<string, Map<string, string>>()),
    children: vi.fn(async () => [
      { id: 'c1', name: 'Otomobil', slug: 'otomobil' },
      { id: 'c2', name: 'Motosiklet', slug: 'motosiklet' },
    ]),
    tree: vi.fn(async () => [
      {
        id: 'v',
        name: 'Vasıta',
        slug: 'vasita',
        children: [
          { id: 'c1', name: 'Otomobil', slug: 'otomobil', children: [] },
          { id: 'c3', name: 'Klasik Otomobil', slug: 'klasik-otomobil', children: [] },
        ],
      },
      { id: 'e', name: 'Emlak', slug: 'emlak', children: [] },
    ]),
  } as unknown as CatalogService;
  const byId = new Map(PLACES.map((p) => [p.id, p]));
  const places = {
    list: vi.fn(async () => PLACES),
    find: async (_: string, id: string) => byId.get(id),
    coordinates: async (_: string, id: string) => (byId.has(id) ? { lat: 41, lng: 29 } : null),
    shortName: async (_: string, __: string, id: string) =>
      id === 'kad' ? ['Kadıköy', 'İstanbul'] : [byId.get(id)?.name ?? '?'],
  } as unknown as PlacesService;
  const storage = { publicUrl: (key: string) => `https://cdn/${key}` } as StorageService;
  const photos = { vector: vi.fn(async (_market: string, _id: string) => [1, 2, 3]) };
  const service = new SearchService(
    index,
    catalog,
    places,
    storage,
    {
      forSellers: vi.fn(async () => new Map()),
      qualifying: vi.fn(async () => []),
    } as never,
    {
      forHits: vi.fn(
        async () => new Map([['b', { deliveryTime: DELIVERY, game: GAME, seller: SELLER }]]),
      ),
    } as never,
    photos as unknown as PhotoSearchService,
  );
  const main = () => search.mock.calls.filter((c) => c[0].track_total_hits !== false);
  const last = () => main().at(-1)![0];
  const promotedCalls = () => search.mock.calls.filter((c) => c[0].track_total_hits === false);
  return { service, search, last, promotedCalls, catalog, places, facets, photos };
}

const params = (query: Record<string, string>) => searchQuerySchema.parse(query);

describe('SearchService fotoğrafla arama', () => {
  it('kimliğin görsel özetiyle arar; süresi dolmuşsa arama yapılmaz', async () => {
    const { service, last, photos, search } = setup();
    await service.search('BG', 'bg', params({ similarTo: PLACE }));
    expect(photos.vector).toHaveBeenCalledWith('BG', PLACE);
    expect(JSON.stringify(last().query)).toContain('"query_vector":[1,2,3]');
    search.mockClear();
    photos.vector.mockRejectedValueOnce(new Error('süresi doldu'));
    await expect(service.search('BG', 'bg', params({ similarTo: PLACE }))).rejects.toThrow(
      'süresi doldu',
    );
    expect(search).not.toHaveBeenCalled();
  });

  it('fotoğrafsız aramada özete bakılmaz', async () => {
    const { service, photos } = setup();
    await service.search('TR', 'tr', params({ q: 'clio' }));
    expect(photos.vector).not.toHaveBeenCalled();
  });
});

describe('SearchService çizilen alan (ADR-0142)', () => {
  const drawn = '40_28_42_28_42_30_40_30';

  it('metindeki yer adı süzgece çevrilmez; harita bütün ilçeleri ve içeridekileri söyler', async () => {
    const { service, last } = setup();
    const result = await service.search('TR', 'tr', params({ q: 'kadıköy', drawn }));
    expect(result.interpreted).toBeNull();
    expect(JSON.stringify(last().query)).toContain('"terms":{"placePath":[');
    const map = await service.map('TR', 'tr', params({ drawn }));
    expect(map).toHaveProperty('area');
    expect(JSON.stringify(last().query)).not.toContain('"placePath":[');
    expect(await service.map('TR', 'tr', params({}))).not.toHaveProperty('area');
  });
});

describe('SearchService.search', () => {
  it('yer adını süzgece çevirir; kartlar, süzgeç sayımları ve etiketler', async () => {
    const { service, last, facets } = setup();
    const result = await service.search(
      'TR',
      'tr',
      params({ q: 'istanbul kadıköy clio', category: CAT, size: '2' }),
    );
    const request = last();
    expect(request.index).toBe('argus-listings-tr');
    const text = JSON.stringify(request.query);
    expect(text).toContain('{"term":{"placePath":"kad"}}');
    expect(text).toContain('"query":"clio"');
    expect(result.interpreted).toEqual({
      placeId: 'kad',
      text: 'clio',
      place: ['Kadıköy', 'İstanbul'],
    });
    expect(result.total).toEqual({ value: 2, exact: true });
    expect(result.page).toBe(1);
    expect(result.nextCursor).toBeNull();
    expect(result.items).toEqual([
      {
        id: 'a',
        slug: 'renault-clio-a',
        title: 'Renault Clio a',
        status: 'ACTIVE',
        price: { amountMinor: 50_000_000, currency: 'TRY' },
        cover: 'https://cdn/public/listings/x/p1-320.webp',
        place: ['Kadıköy', 'İstanbul'],
        safePayment: true,
        publishedAt: '2026-12-01T00:00:00.000Z',
        highlights: { urgent: false, bold: false, frame: false },
        store: null,
        photos: [
          'https://cdn/public/listings/x/p1-320.webp',
          'https://cdn/public/listings/x/p2-320.webp',
        ],
        // Seçim değeri etikete çevrilir; etiketi yoksa ham değer; sütun dışı alan yok.
        summary: { brand: 'Renault', km: 12_000, color: 'mavi' },
        // Eski belge: favori sayısı 0, kargo bedava ve video yok; araçta ürün bilgisi yok.
        favoriteCount: 0,
        freeShipping: false,
        hasVideo: false,
      },
      // Dijital ilanda teslim süresi ve satıcı (giydirme e2); diğerinde (yukarıda) alan yok.
      expect.objectContaining({
        id: 'b',
        cover: null,
        photos: [],
        summary: {},
        deliveryTime: DELIVERY,
        game: GAME,
        seller: SELLER,
      }),
    ]);
    // Tablo sütunları: yapılandırma sırası, ad ve birim kategori şemasından; şemada olmayan
    // (model, yıl) düşer.
    expect(result.columns).toEqual([
      { key: 'brand', name: 'Marka', unit: null, better: null },
      { key: 'km', name: 'KM', unit: 'km', better: 'lower' },
      { key: 'color', name: 'Renk', unit: null, better: null },
    ]);
    expect(facets.labels).toHaveBeenCalledWith(
      new Map([
        ['brand', ['renault']],
        ['color', ['mavi']],
      ]),
    );
    expect(result.promoted).toEqual([
      expect.objectContaining({ id: 'p', highlights: { urgent: true, bold: false, frame: false } }),
    ]);
    expect(facets.labels).toHaveBeenCalledWith(new Map([['brand', ['renault', 'ghost']]]));
    expect(result.facets).toEqual({
      categories: [{ id: 'c1', name: 'Otomobil', slug: 'otomobil', count: 2 }],
      price: { min: 1, max: 9 },
      attributes: [
        {
          key: 'brand',
          type: 'SELECT',
          name: 'Marka',
          unit: null,
          dependsOn: null,
          buckets: [
            { value: 'renault', label: 'Renault', count: 2 },
            { value: 'ghost', label: null, count: 1 },
          ],
        },
        { key: 'km', type: 'NUMBER', name: 'KM', unit: 'km', dependsOn: null, min: 10, max: 20 },
      ],
    });
  });

  it('metin araması tek kategoride toplanıyorsa o kategori döner; kategori seçiliyken dönmez', async () => {
    const { service } = setup();
    const byText = await service.search('TR', 'tr', params({ q: 'clio' }));
    expect(byText.facets.focus).toEqual({ id: 'c1', name: 'Otomobil' });
    for (const query of [{ q: 'clio', category: CAT }, {}] as Record<string, string>[]) {
      const result = await service.search('TR', 'tr', params(query));
      expect(result.facets).not.toHaveProperty('focus');
    }
  });

  it('üst kategorinin şemasında olmayan seçeneğin adı katalogdan gelir', async () => {
    const { service, catalog } = setup();
    vi.mocked(catalog.optionLabels).mockResolvedValue(
      new Map([['brand', new Map([['ghost', 'Hayalet']])]]),
    );
    const result = await service.search('TR', 'tr', params({ category: CAT }));
    const brand = result.facets.attributes.find((facet) => facet.key === 'brand');
    expect(brand).toMatchObject({
      buckets: [
        { value: 'renault', label: 'Renault' },
        { value: 'ghost', label: 'Hayalet' },
      ],
    });
    // Yalnızca adı bulunamayan değer aranır.
    expect(catalog.optionLabels).toHaveBeenCalledWith('TR', 'tr', new Map([['brand', ['ghost']]]));
  });

  it('öne çıkanlar bandı: aynı süzgeçler, yalnızca süren doping, rastgele sıra; ilk sayfada', async () => {
    const { service, promotedCalls } = setup();
    await service.search('TR', 'tr', params({ q: 'clio', category: CAT, safePay: 'true' }));
    const band = promotedCalls().at(-1)![0];
    expect(band.size).toBe(4);
    const text = JSON.stringify(band.query);
    expect(text).toContain('"topUntil":{"gt"');
    expect(text).toContain(`{"term":{"categoryPath":"${CAT}"}}`);
    expect(text).toContain('{"term":{"safePayment":true}}');
    expect(text).toContain('"query":"clio"');
    expect(text).toContain('"random_score"');

    const next = await service.search('TR', 'tr', params({ q: 'clio', page: '2' }));
    expect(next.promoted).toEqual([]);
    expect(promotedCalls()).toHaveLength(1);
  });

  it('bant okunamazsa sonuçlar yine döner; vitrin ayrı sorgu', async () => {
    const failing = setup({ promotedFails: true });
    const result = await failing.service.search('TR', 'tr', params({ q: 'clio' }));
    expect(result.items).toHaveLength(2);
    expect(result.promoted).toEqual([]);

    const { service, promotedCalls } = setup();
    const showcase = await service.showcase('TR', 'tr');
    expect(showcase.items.map((c) => c.id)).toEqual(['p']);
    const request = promotedCalls().at(-1)![0];
    expect(request.size).toBe(8);
    expect(JSON.stringify(request.query)).toContain('"showcaseUntil":{"gt"');
    expect(JSON.stringify(request.query)).not.toContain('categoryPath');

    // Bölüm vitrini: kategori ağacıyla süzülür.
    await service.showcase('TR', 'tr', 'c0ffee00-0000-4000-8000-000000000001');
    expect(JSON.stringify(promotedCalls().at(-1)![0].query)).toContain(
      '{"term":{"categoryPath":"c0ffee00-0000-4000-8000-000000000001"}}',
    );

    // Sık ızgaralı sayfa ayarlanandan fazlasını ister.
    await service.showcase('TR', 'tr', 'c0ffee00-0000-4000-8000-000000000001', 21);
    expect(promotedCalls().at(-1)![0].size).toBe(21);
  });

  it('yorum kapalıyken, açık yer veya konum verilince yer adı metinde kalır', async () => {
    const { service, last, places } = setup();
    for (const query of <Record<string, string>[]>[
      { q: 'istanbul clio', interpret: 'false' },
      { q: 'istanbul clio', place: PLACE },
      { q: 'istanbul clio', near: '41,29' },
    ]) {
      const result = await service.search('TR', 'tr', params(query));
      expect(result.interpreted).toBeNull();
      expect(JSON.stringify(last().query)).toContain('"query":"istanbul clio"');
    }
    // Yer listesi bir kez okunur (önbellek).
    await service.search('TR', 'tr', params({ q: 'istanbul' }));
    await service.search('TR', 'tr', params({ q: 'rize' }));
    expect(places.list).toHaveBeenCalledTimes(1);
  });

  it('yalnızca yer adı: metin araması yok, en yeni sırası', async () => {
    const { service, last, catalog } = setup();
    const result = await service.search('TR', 'tr', params({ q: 'İstanbul' }));
    expect(result.interpreted).toEqual({ placeId: 'ist', text: '', place: ['İstanbul'] });
    expect(last().sort).toEqual([{ publishedAt: 'desc' }, { id: 'asc' }]);
    expect(JSON.stringify(last().query)).not.toContain('multi_match');
    // Kategorisiz: kök kategoriler sayılır, alan süzgeci yok.
    expect(catalog.facetSchema).not.toHaveBeenCalled();
    expect(catalog.children).toHaveBeenCalledWith('TR', 'tr', null);
    expect(result.facets.attributes).toEqual([]);
  });

  it('yakınlık sırası seçilen yerin merkezini kullanır', async () => {
    const { service, last } = setup();
    await service.search('TR', 'tr', params({ place: PLACE, sort: 'nearest' }));
    expect(last().sort).toEqual([
      { _geo_distance: { location: { lat: 41, lon: 29 }, order: 'asc', unit: 'km' } },
      { id: 'asc' },
    ]);
  });

  it('imleçle sayfa numarası yok; tam sayfada sonraki imleç', async () => {
    const { service } = setup();
    const cursor = encodeCursor('newest', [1, 'x']);
    const result = await service.search('TR', 'tr', params({ cursor, size: '2', page: '1' }));
    expect(result.page).toBeNull();
    // İki sonuç, toplam iki: imleçle gelinen sayfada `from` 0 olduğu için devamı varsayılmaz.
    expect(result.nextCursor).toBeNull();
  });

  it('hatalar: bilinmeyen yer 404, geçersiz imleç 400, arama motoru 503', async () => {
    const { service, search } = setup();
    const missing = await rejection(
      service.search('TR', 'tr', params({ place: '2b6c2a5e-3f1d-4c3b-9a7e-1f2d3c4b5a69' })),
    );
    expect(missing).toMatchObject({ key: 'listing.errors.placeNotFound' });
    expect(missing.getStatus()).toBe(HttpStatus.NOT_FOUND);

    const cursor = await rejection(
      service.search('TR', 'tr', params({ sort: 'priceAsc', cursor: encodeCursor('newest', [1]) })),
    );
    expect(cursor.getStatus()).toBe(HttpStatus.BAD_REQUEST);
    expect(cursor.details.fields).toEqual([{ field: 'cursor', code: 'invalidCursor' }]);

    search.mockRejectedValueOnce(new Error('connect ECONNREFUSED'));
    const down = await rejection(service.search('TR', 'tr', params({})));
    expect(down).toMatchObject({ key: 'common.errors.unavailable' });
    expect(down.getStatus()).toBe(HttpStatus.SERVICE_UNAVAILABLE);
  });
});

describe('SearchService.suggest', () => {
  it('kategori adları (kelime başı, yazım farkı önemsiz) ve tekilleşmiş başlıklar', async () => {
    const { service, last, catalog } = setup();
    const result = await service.suggest('TR', 'tr', 'otom');
    expect(result.categories).toEqual([
      {
        id: 'c1',
        name: 'Otomobil',
        slug: 'otomobil',
        parents: ['Vasıta'],
        path: ['vasita', 'otomobil'],
      },
      {
        id: 'c3',
        name: 'Klasik Otomobil',
        slug: 'klasik-otomobil',
        parents: ['Vasıta'],
        path: ['vasita', 'klasik-otomobil'],
      },
    ]);
    expect(result.queries).toEqual(['Renault Clio', 'Renault Megane']);
    expect(last().query).toEqual({
      match_bool_prefix: { title: { query: 'otom', analyzer: 'fold', operator: 'and' } },
    });
    expect((await service.suggest('TR', 'tr', 'VASITA')).categories).toHaveLength(1);
    expect((await service.suggest('TR', 'tr', '—')).categories).toEqual([]);
    // Kategori listesi önbellekte.
    expect(catalog.tree).toHaveBeenCalledTimes(1);
  });

  it('arama motoru erişilemezse yalnızca kategoriler', async () => {
    const { service, search } = setup();
    search.mockRejectedValueOnce(new Error('down'));
    await expect(service.suggest('TR', 'tr', 'emlak')).resolves.toEqual({
      categories: [{ id: 'e', name: 'Emlak', slug: 'emlak', parents: [], path: ['emlak'] }],
      queries: [],
    });
  });
});

describe('SearchService tablo görünümü', () => {
  it('kategorisiz aramada sütun ve özet yok; fotoğraf eski belgede kapaktan', async () => {
    const { service } = setup();
    const result = await service.search('TR', 'tr', params({ q: 'clio' }));
    expect(result).not.toHaveProperty('columns');
    expect(result.items[0]).not.toHaveProperty('summary');
    expect(result.promoted[0]!.photos).toEqual(['https://cdn/public/listings/x/p1-320.webp']);
  });

  it('araç kartında bilgi satırı: sayılar sayı, seçim etiketle, ayardaki sırayla', async () => {
    const { service, catalog, search } = setup();
    vi.mocked(catalog.keysById).mockResolvedValue(
      new Map([
        ['v', 'vehicles'],
        ['m', 'fashion'],
      ]),
    );
    vi.mocked(catalog.optionLabels).mockResolvedValue(
      new Map([['fuel', new Map([['diesel', 'Dizel']])]]),
    );
    const attrs = { k_fuel: 'diesel', n_km: 84_500, n_year: 2022 };
    search.mockResolvedValueOnce({
      hits: {
        total: { value: 2, relation: 'eq' },
        hits: [
          { _source: source('a', { categoryPath: ['v', CAT], attrs }), sort: [1, 'a'] },
          { _source: source('b', { categoryPath: ['m', CAT], attrs }), sort: [1, 'b'] },
        ],
      },
      aggregations: {},
    } as never);
    const { items } = await service.search('TR', 'tr', params({ category: CAT, page: '2' }));
    expect(items[0]!.specs).toEqual([
      { key: 'year', value: 2022 },
      { key: 'km', value: 84_500 },
      { key: 'fuel', value: 'Dizel' },
    ]);
    // Modada bu satır yok.
    expect(items[1]).not.toHaveProperty('specs');
  });

  it('mağazalara gözatınca ev ve araç gelmez; kategori ya da metinle aranınca gelir', async () => {
    const { service, catalog } = setup();
    await service.search('TR', 'tr', params({ store: 'true' }));
    expect(catalog.idsByKeys).toHaveBeenCalledWith('TR', STORE_SHELF_EXCLUDED_ROOTS);
    vi.mocked(catalog.idsByKeys).mockClear();
    await service.search('TR', 'tr', params({ store: 'true', category: CAT }));
    await service.search('TR', 'tr', params({ store: 'true', q: 'clio' }));
    expect(catalog.idsByKeys).not.toHaveBeenCalledWith('TR', STORE_SHELF_EXCLUDED_ROOTS);
  });

  it('sütunsuz kök kategoride (ör. ikinci el) sütun yok', async () => {
    const { service, catalog } = setup();
    vi.mocked(catalog.categoryKeys).mockResolvedValueOnce(['secondHand', 'secondHand.home']);
    const result = await service.search('TR', 'tr', params({ category: CAT }));
    expect(result).not.toHaveProperty('columns');
    expect(result.items[0]).not.toHaveProperty('summary');
  });
});

describe('SearchService.deals', () => {
  const query = { page: 1, size: 24, distinct: false };

  it('önceki fiyat mağazasız ilanda da gelir; dünya bu marketin kökleriyle süzülür', async () => {
    const { service, search, last } = setup();
    search.mockResolvedValueOnce({
      hits: {
        total: { value: 1, relation: 'eq' },
        hits: [{ _source: source('d', { dropFromMinor: 60_000_000, dropUntil: FUTURE }) }],
      },
      aggregations: { best: { value: 16 }, w_classifieds: { doc_count: 1 } },
    } as never);
    const result = await service.deals('TR', 'tr', { ...query, world: 'classifieds' });
    expect(result).toMatchObject({ total: 1, best: 16, page: 1, size: 24 });
    expect(result.worlds).toEqual({ classifieds: 1, secondhand: 0, stores: 0, games: 0 });
    expect(result.items[0]).toMatchObject({
      id: 'd',
      store: null,
      previousPrice: { amountMinor: 60_000_000, currency: 'TRY' },
      cover: 'https://cdn/public/listings/x/p1-320.webp',
      coverMedium: 'https://cdn/public/listings/x/p1-800.webp',
    });
    expect(JSON.stringify(last().post_filter)).toContain('"vehicles"');
  });

  it('kapalı markette arama yapılmaz', async () => {
    const { service, search } = setup();
    applyMarketOverrides('TR', { listing: { weeklyDeals: { enabled: false } } });
    expect(await service.deals('TR', 'tr', query)).toMatchObject({ items: [], total: 0 });
    expect(search).not.toHaveBeenCalled();
    applyMarketOverrides('TR', {});
  });
});
