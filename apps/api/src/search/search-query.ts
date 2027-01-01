import type { estypes } from '@elastic/elasticsearch';
import type { AttributeType } from '../catalog/attribute-schema.js';
import { attrField } from './search-document.js';
import {
  PAGE_SIZE_DEFAULT,
  type AttributeFilter,
  type SearchParams,
  type SearchSort,
} from './search.schemas.js';

/** Kategorinin süzülebilir bir alanı (süzgeç ve sayım için). */
export interface FacetAttribute {
  readonly key: string;
  readonly type: AttributeType;
}

/** Sorgunun servis tarafında çözülmüş hâli: yer yorumu, konum, kategori şeması. */
export interface QueryPlan {
  readonly params: SearchParams;
  /** Aranacak metin: sorgudan süzgece çevrilen yer adları çıkarılmış; boşsa metin araması yok. */
  readonly text: string | null;
  /** Fotoğrafla arama (rakip 3c): aranan fotoğrafın görsel özeti. */
  readonly similarTo?: readonly number[];
  /** Açık veya sorgudan çıkarılan yer süzgeci. */
  readonly placeId: string | null;
  /** Haritada çizilen alandaki ilçeler (ADR-0142); boş dizi sonuç döndürmez. */
  readonly placeIds?: readonly string[];
  /** Yakınlık sıralaması ve yarıçap için merkez: `near` veya seçilen yerin merkezi. */
  readonly origin: { readonly lat: number; readonly lng: number } | null;
  /** Seçilen kategorinin süzülebilir alanları; kategori yoksa boş (alan süzgeci yok sayılır). */
  readonly attributes: readonly FacetAttribute[];
  /** Sayısı istenecek alt kategoriler (kategori yoksa kök kategoriler). */
  readonly childCategories: readonly string[];
  /** Sonuçların kategorilere dağılımı da istenir (kategorisiz metin araması). */
  readonly focus?: boolean;
  /** Yalnızca bu andan sonra yayınlananlar (kayıtlı arama özeti; herkese açık parametre değil). */
  readonly publishedAfter?: Date;
  /**
   * Yalnızca bu satıcıların ilanları (veritabanı kimlikleri): mağaza içi arama ve mağaza
   * sinyali süzgeçlerinin kesişimi. Boş dizi sonuç döndürmez; yoksa süzgeç yok.
   */
  readonly sellerIds?: readonly string[];
  /** Bu kategorilerin alt ağaçları gelmez (mağazalar dünyasında oyun ve e-pin). */
  readonly excludedCategories?: readonly string[];
  /** Bu kategorilerden en az birinin alt ağacı (mağaza bölümü); boş dizi sonuç döndürmez. */
  readonly includedCategories?: readonly string[];
}

export interface BuiltQuery {
  readonly request: Omit<estypes.SearchRequest, 'index'>;
  readonly from: number;
  readonly size: number;
  readonly sortKey: string;
  /**
   * "Önerilen" sıralamada yenilik puanının zaman çapası (epoch ms). Sonraki sayfa aynı çapayla
   * istenir: puan zamanla değiştiği için çapa her istekte "şimdi" olsaydı sayfa sınırındaki ilan
   * tekrar gelir veya atlanırdı.
   */
  readonly origin?: number;
}

/** Bu sayıya kadar toplam tam sayılır; ötesi "10 000+" (ADR-0020). */
export const TOTAL_HITS_LIMIT = 10_000;
/** Seçimli alan sayımında en çok bu kadar değer döner. */
const TERMS_FACET_SIZE = 200;
/** Hedef kategori hesabında sayılan kategori: en kalabalıklar yeter. */
const FOCUS_FACET_SIZE = 100;

/**
 * Metin alanları ve ağırlıkları. Ana alanlar `fold` analizörüyle (yazım ve alfabe farkı yok),
 * dil alt alanları kök bulmayla (kiralık/kiralıklar) eşleşir. Aynı analizördeki alanlar tek
 * alan gibi aranır (`cross_fields`): "renault clio istanbul" kelimeleri farklı alanlarda olabilir.
 */
const TEXT_FIELDS = [
  'title^4',
  'categoryText^3',
  'attributeText^2',
  'placeText^2',
  'description',
  'title.tr^2',
  'title.bg^2',
  'title.en^2',
  'description.tr^0.5',
  'description.bg^0.5',
  'description.en^0.5',
  'title.digits^0.5',
];
/** Yazım hatası toleransı yalnızca kısa alanlarda; eş anlamlı genişletmesi olmadan. */
const FUZZY_FIELDS = ['title^2', 'categoryText', 'attributeText'];

/** Kart için gereken belge alanları. */
export const CARD_SOURCE = [
  'id',
  'title',
  'priceMinor',
  'currency',
  'coverKey',
  'photoKeys',
  'hasVideo',
  'attrs',
  'categoryPath',
  'listingType',
  'brand',
  'freeShipping',
  'favoriteCount',
  'stock',
  'soldCount',
  'dropFromMinor',
  'dropUntil',
  'placeId',
  'safePayment',
  'publishedAt',
  'categoryId',
  'urgentUntil',
  'boldUntil',
  'frameUntil',
  'storeSlug',
  'storeName',
  'storeUntil',
  'sellerId',
] as const;

export type CardSource = Pick<
  {
    id: string;
    title: string;
    priceMinor: number | null;
    currency: string;
    coverKey: string | null;
    /** Eşleme 5 öncesi belgelerde yok. */
    photoKeys?: readonly string[];
    /** Eşleme 9 öncesi belgelerde yok (rakip 3b). */
    hasVideo?: boolean;
    attrs?: Readonly<Record<string, number | string | boolean | readonly string[]>>;
    /** Kökten yaprağa kategori kimlikleri. */
    categoryPath?: readonly string[];
    listingType?: string;
    /** Eşleme 7 öncesi belgelerde yok (giydirme c). */
    brand?: string | null;
    freeShipping?: boolean;
    favoriteCount?: number;
    /** Eşleme 8 öncesi belgelerde yok (giydirme d3). */
    stock?: number | null;
    soldCount?: number;
    dropFromMinor?: number | null;
    dropUntil?: string | null;
    placeId: string | null;
    safePayment: boolean;
    publishedAt: string | null;
    categoryId: string;
    urgentUntil: string | null;
    boldUntil: string | null;
    frameUntil: string | null;
    storeSlug: string | null;
    storeName: string | null;
    storeUntil: string | null;
    sellerId: string;
  },
  (typeof CARD_SOURCE)[number]
>;

export function sortKey(sort: SearchSort): string {
  return typeof sort === 'string' ? sort : `attr:${sort.attribute}:${sort.direction}`;
}

/** Sıralama: her zaman ilan kimliğiyle biter (imleç için kararlı sıra). */
function sortClause(plan: QueryPlan, sort: SearchSort): estypes.SortCombinations[] {
  const tie: estypes.SortCombinations = { id: 'asc' };
  if (typeof sort !== 'string') {
    const attribute = plan.attributes.find((a) => a.key === sort.attribute && a.type === 'NUMBER');
    if (!attribute) return [{ publishedAt: 'desc' }, tie];
    return [
      {
        [`attrs.${attrField(attribute.key, 'NUMBER')}`]: {
          order: sort.direction,
          missing: '_last',
          unmapped_type: 'double',
        },
      },
      tie,
    ];
  }
  switch (sort) {
    case 'recommended':
      return [{ _score: { order: 'desc' } }, { publishedAt: 'desc' }, tie];
    case 'newest':
      return [{ publishedAt: 'desc' }, tie];
    case 'popular':
      return [
        { favoriteCount: { order: 'desc', missing: '_last', unmapped_type: 'integer' } },
        { publishedAt: 'desc' },
        tie,
      ];
    case 'bestselling':
      return [
        { soldCount: { order: 'desc', missing: '_last', unmapped_type: 'integer' } },
        { publishedAt: 'desc' },
        tie,
      ];
    case 'fastest':
      return [
        { deliverySeconds: { order: 'asc', missing: '_last', unmapped_type: 'integer' } },
        { publishedAt: 'desc' },
        tie,
      ];
    case 'priceAsc':
      return [{ priceMinor: { order: 'asc', missing: '_last' } }, tie];
    case 'priceDesc':
      return [{ priceMinor: { order: 'desc', missing: '_last' } }, tie];
    case 'nearest':
      return plan.origin
        ? [
            {
              _geo_distance: {
                location: { lat: plan.origin.lat, lon: plan.origin.lng },
                order: 'asc',
                unit: 'km',
              },
            },
            tie,
          ]
        : [{ publishedAt: 'desc' }, tie];
  }
}

/** Sekiz ila on hane, önünde `#` olabilir: ilan numarası (ADR-0140). */
const LISTING_NUMBER = /^#?(\d{8,10})$/;

/** Numara yazan ilanı bulur; aynı sayı başlıkta da geçebilir (parça kodu), metin de aranır. */
function searchText(text: string): estypes.QueryDslQueryContainer {
  const number = LISTING_NUMBER.exec(text.trim())?.[1];
  if (!number) return textQuery(text);
  return {
    bool: {
      should: [{ term: { number: { value: number, boost: 100 } } }, textQuery(text)],
      minimum_should_match: 1,
    },
  };
}

function textQuery(text: string): estypes.QueryDslQueryContainer {
  return {
    bool: {
      should: [
        {
          multi_match: {
            query: text,
            type: 'cross_fields',
            operator: 'and',
            fields: TEXT_FIELDS,
          },
        },
        {
          multi_match: {
            query: text,
            type: 'best_fields',
            operator: 'and',
            fields: FUZZY_FIELDS,
            // Üç harfte bir harf farkı başka kelimedir ("utv" ile "ütü"): tolerans dört harften başlar.
            fuzziness: 'AUTO:4,7',
            prefix_length: 1,
            max_expansions: 50,
            analyzer: 'fold',
            boost: 0.3,
          },
        },
      ],
      minimum_should_match: 1,
    },
  };
}

/** Fotoğrafla aramada en çok bu kadar benzer ilan (süzgeçlerden sonra). */
const SIMILAR_RESULTS = 200;
const SIMILAR_CANDIDATES = 400;
/**
 * Bundan az benzeyen ilan gelmez (iki görsel özetin kosinüsü). Örnek ilanlarda ölçüldü:
 * 0,30–0,35 arasındaki eşleşmelerin %75'i aynı ana kategoriden, altında yarısı alakasız.
 */
const MIN_SIMILARITY = 0.3;

/**
 * Aramanın eşleşme koşulu: metin ya da fotoğrafa benzerlik. Fotoğrafla aramada süzgeçler ve
 * metin yakınlık hesabının içindedir: en benzer ilanlar uyanların arasından seçilir.
 */
function matchClause(plan: QueryPlan): { readonly must?: estypes.QueryDslQueryContainer[] } {
  const text = plan.text ? [searchText(plan.text)] : [];
  if (!plan.similarTo) return text.length > 0 ? { must: text } : {};
  return {
    must: [
      {
        knn: {
          field: 'coverVector',
          query_vector: [...plan.similarTo],
          k: SIMILAR_RESULTS,
          num_candidates: SIMILAR_CANDIDATES,
          similarity: MIN_SIMILARITY,
          filter: [...baseFilters(plan), ...text],
        },
      },
    ],
  };
}

/** Sayım etkilenmeden uygulanan süzgeçler: kategori, yer, konum, anahtarlar, tarih. */
function baseFilters(plan: QueryPlan): estypes.QueryDslQueryContainer[] {
  const { params } = plan;
  const filters: estypes.QueryDslQueryContainer[] = [];
  if (params.category) filters.push({ term: { categoryPath: params.category } });
  if (plan.excludedCategories?.length) {
    filters.push({
      bool: { must_not: { terms: { categoryPath: [...plan.excludedCategories] } } },
    });
  }
  if (plan.includedCategories) {
    filters.push({ terms: { categoryPath: [...plan.includedCategories] } });
  }
  if (plan.placeId) filters.push({ term: { placePath: plan.placeId } });
  if (plan.placeIds) filters.push({ terms: { placePath: [...plan.placeIds] } });
  if (params.radiusKm !== undefined && plan.origin) {
    filters.push({
      geo_distance: {
        distance: `${params.radiusKm}km`,
        location: { lat: plan.origin.lat, lon: plan.origin.lng },
      },
    });
  }
  if (params.safePay) filters.push({ term: { safePayment: true } });
  if (params.business !== undefined) filters.push({ term: { sellerBusiness: params.business } });
  // Mağaza aboneliği süresi sorgu anında karşılaştırılır (ADR-0057).
  if (params.store) filters.push({ range: { storeUntil: { gt: 'now' } } });
  if (params.freeShipping) filters.push({ term: { freeShipping: true } });
  // Raflar (giydirme d3): satışı olmayan ürün "çok satan" değildir; indirimin süresi sorguda.
  if (params.sort === 'bestselling') filters.push({ range: { soldCount: { gte: 1 } } });
  if (params.priceDrop) filters.push({ range: { dropUntil: { gt: 'now' } } });
  if (plan.sellerIds) filters.push({ terms: { sellerId: [...plan.sellerIds] } });
  if (params.photos) filters.push({ range: { photoCount: { gte: 1 } } });
  // Çipler yalnızca parça bilgisi verilmiş ilanları getirir (boş şema "değişensiz" sayılmaz).
  if (params.noReplaced || params.noPaint) filters.push({ term: { bodyKnown: true } });
  if (params.noReplaced) filters.push({ term: { bodyReplaced: false } });
  if (params.noPaint) filters.push({ term: { bodyPainted: false } });
  if (params.since) filters.push({ range: { publishedAt: { gte: `now-${params.since}/m` } } });
  if (plan.publishedAfter) {
    filters.push({ range: { publishedAt: { gt: plan.publishedAfter.toISOString() } } });
  }
  return filters;
}

function attributeFilter(
  attribute: FacetAttribute,
  filter: AttributeFilter,
): estypes.QueryDslQueryContainer | null {
  const field = `attrs.${attrField(attribute.key, attribute.type)}`;
  switch (attribute.type) {
    case 'SELECT':
    case 'MULTISELECT':
      return filter.values?.length ? { terms: { [field]: filter.values } } : null;
    case 'BOOLEAN': {
      const value = filter.values?.[0];
      return value === 'true' || value === 'false' ? { term: { [field]: value === 'true' } } : null;
    }
    case 'NUMBER':
      return filter.min !== undefined || filter.max !== undefined
        ? {
            range: {
              [field]: {
                ...(filter.min !== undefined ? { gte: filter.min } : {}),
                ...(filter.max !== undefined ? { lte: filter.max } : {}),
              },
            },
          }
        : null;
    default:
      return null;
  }
}

/**
 * Sayımı olan süzgeçler (fiyat ve kategori alanları). Sonuçlara `post_filter` ile uygulanır;
 * her sayım kendi süzgeci dışındakilerle hesaplanır: "Renault" seçiliyken diğer markaların
 * sayıları da görünür.
 */
function facetFilters(plan: QueryPlan): Map<string, estypes.QueryDslQueryContainer> {
  const { params } = plan;
  const filters = new Map<string, estypes.QueryDslQueryContainer>();
  if (params.priceMin !== undefined || params.priceMax !== undefined) {
    filters.set('price', {
      range: {
        priceMinor: {
          ...(params.priceMin !== undefined ? { gte: params.priceMin } : {}),
          ...(params.priceMax !== undefined ? { lte: params.priceMax } : {}),
        },
      },
    });
  }
  for (const attribute of plan.attributes) {
    const wanted = params.attributes[attribute.key];
    const clause = wanted ? attributeFilter(attribute, wanted) : null;
    if (clause) filters.set(`a_${attribute.key}`, clause);
  }
  return filters;
}

const allExcept = (
  filters: ReadonlyMap<string, estypes.QueryDslQueryContainer>,
  own: string | null,
): estypes.QueryDslQueryContainer => ({
  bool: { filter: [...filters].filter(([name]) => name !== own).map(([, clause]) => clause) },
});

function aggregations(
  plan: QueryPlan,
  filters: ReadonlyMap<string, estypes.QueryDslQueryContainer>,
): Record<string, estypes.AggregationsAggregationContainer> {
  const aggs: Record<string, estypes.AggregationsAggregationContainer> = {
    price: {
      filter: allExcept(filters, 'price'),
      aggs: { stats: { stats: { field: 'priceMinor' } } },
    },
  };
  if (plan.childCategories.length > 0) {
    aggs.cat = {
      filter: allExcept(filters, null),
      aggs: {
        terms: {
          terms: {
            field: 'categoryPath',
            include: [...plan.childCategories],
            size: plan.childCategories.length,
          },
        },
      },
    };
  }
  if (plan.focus) {
    aggs.focus = {
      filter: allExcept(filters, null),
      aggs: { terms: { terms: { field: 'categoryPath', size: FOCUS_FACET_SIZE } } },
    };
  }
  for (const attribute of plan.attributes) {
    const name = `a_${attribute.key}`;
    const field = `attrs.${attrField(attribute.key, attribute.type)}`;
    const inner: estypes.AggregationsAggregationContainer | null =
      attribute.type === 'NUMBER'
        ? { stats: { field } }
        : attribute.type === 'SELECT' ||
            attribute.type === 'MULTISELECT' ||
            attribute.type === 'BOOLEAN'
          ? { terms: { field, size: TERMS_FACET_SIZE } }
          : null;
    if (inner) aggs[name] = { filter: allExcept(filters, name), aggs: { inner } };
  }
  return aggs;
}

/**
 * "Önerilen" sıralama: metin uygunluğu × (1 + yenilik + fotoğraf). Yeni ilan en çok iki kat,
 * fotoğraflı ilan 1,5 kat öne çıkar; eski ama çok uygun ilan kaybolmaz.
 */
function recommended(
  query: estypes.QueryDslQueryContainer,
  origin: number,
): estypes.QueryDslQueryContainer {
  return {
    function_score: {
      query,
      functions: [
        { weight: 1 },
        {
          gauss: {
            publishedAt: {
              origin: new Date(origin).toISOString(),
              scale: '14d',
              offset: '1d',
              decay: 0.5,
            },
          },
          weight: 1,
        },
        { filter: { range: { photoCount: { gte: 1 } } }, weight: 0.5 },
      ],
      score_mode: 'sum',
      boost_mode: 'multiply',
    },
  };
}

/**
 * İmleç: sıralama adı, son ilanın sıralama değerleri ve (önerilen sıralamada) puanın zaman
 * çapası (base64url JSON).
 */
export function encodeCursor(
  sort: string,
  values: readonly estypes.FieldValue[],
  origin?: number,
): string {
  return Buffer.from(
    JSON.stringify({ s: sort, v: values, ...(origin === undefined ? {} : { o: origin }) }),
  ).toString('base64url');
}

/** İmleçteki zaman çapası; yoksa veya geçersizse null. */
export function cursorOrigin(cursor: string): number | null {
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as {
      o?: unknown;
    } | null;
    const origin = parsed?.o;
    return typeof origin === 'number' && Number.isSafeInteger(origin) && origin > 0 ? origin : null;
  } catch {
    return null;
  }
}

/** Geçersiz veya başka sıralamanın imleci: null. */
export function decodeCursor(cursor: string, sort: string): estypes.FieldValue[] | null {
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as unknown;
    if (typeof parsed !== 'object' || parsed === null) return null;
    const { s, v } = parsed as { s?: unknown; v?: unknown };
    if (s !== sort || !Array.isArray(v) || v.length === 0 || v.length > 4) return null;
    const scalar = (x: unknown) =>
      x === null || typeof x === 'string' || typeof x === 'number' || typeof x === 'boolean';
    return v.every(scalar) ? (v as estypes.FieldValue[]) : null;
  } catch {
    return null;
  }
}

export class InvalidCursorError extends Error {
  constructor() {
    super('invalid search cursor');
    this.name = 'InvalidCursorError';
  }
}

/** Elasticsearch arama isteği (saf işlev; dizin adı servis tarafından eklenir). */
export function buildSearchQuery(plan: QueryPlan, now = new Date()): BuiltQuery {
  const { params } = plan;
  const sort: SearchSort = params.sort ?? (plan.text || plan.similarTo ? 'recommended' : 'newest');
  const key = sortKey(sort);
  const size = params.size ?? PAGE_SIZE_DEFAULT;
  let from = ((params.page ?? 1) - 1) * size;
  let searchAfter: estypes.FieldValue[] | undefined;
  if (params.cursor) {
    const decoded = decodeCursor(params.cursor, key);
    if (!decoded) throw new InvalidCursorError();
    searchAfter = decoded;
    from = 0;
  }

  const filters = facetFilters(plan);
  let query: estypes.QueryDslQueryContainer = {
    bool: {
      ...matchClause(plan),
      filter: baseFilters(plan),
    },
  };
  // Fotoğrafla aramada "önerilen" yalnızca benzerliktir: yenilik ve fotoğraf puanı karışmaz.
  const origin =
    sort === 'recommended' && !plan.similarTo
      ? ((params.cursor ? cursorOrigin(params.cursor) : null) ?? now.getTime())
      : undefined;
  if (origin !== undefined) query = recommended(query, origin);

  return {
    request: {
      query,
      ...(filters.size > 0 ? { post_filter: allExcept(filters, null) } : {}),
      aggs: aggregations(plan, filters),
      sort: sortClause(plan, sort),
      from,
      size,
      ...(searchAfter ? { search_after: searchAfter } : {}),
      track_total_hits: TOTAL_HITS_LIMIT,
      _source: [...CARD_SOURCE],
    },
    from,
    size,
    sortKey: key,
    ...(origin === undefined ? {} : { origin }),
  };
}

/**
 * Doping ile öne çıkan ilanlar (ADR-0056): ürünün bitişi "şimdi"den sonra olanlar arasından
 * rastgele sıra (tohum `rotationMinutes` boyunca sabit). `TOP` bandı aramanın bütün
 * süzgeçlerini izler; `SHOWCASE` ana sayfa vitrinidir (süzgeçsiz). Sayım yok.
 */
export function buildPromotedQuery(
  input: {
    readonly field: 'topUntil' | 'showcaseUntil';
    readonly size: number;
    readonly seed: number;
    readonly plan?: QueryPlan;
    /** Bölüm vitrini: kategori ve alt kategorileri (Faz 8g, dijital bölüm). */
    readonly category?: string;
  },
  now: Date,
): Omit<estypes.SearchRequest, 'index'> {
  const { plan } = input;
  const filters: estypes.QueryDslQueryContainer[] = [
    { range: { [input.field]: { gt: now.toISOString() } } },
  ];
  if (plan) filters.push(...baseFilters(plan), ...facetFilters(plan).values());
  if (input.category) filters.push({ term: { categoryPath: input.category } });
  return {
    query: {
      function_score: {
        query: {
          bool: {
            ...(plan ? matchClause(plan) : {}),
            filter: filters,
          },
        },
        functions: [{ random_score: { seed: input.seed, field: '_seq_no' } }],
        boost_mode: 'replace',
      },
    },
    size: input.size,
    track_total_hits: false,
    _source: [...CARD_SOURCE],
  };
}

/** Aralık seçicide en çok bu kadar çubuk (giydirme b3). */
const DISTRIBUTION_BUCKETS = 24;

/** Dağılımı istenebilen alan: fiyat veya kategorinin sayı alanı; değilse null. */
function distributionField(plan: QueryPlan, attribute: string) {
  if (attribute === 'price') return { field: 'priceMinor', own: 'price' };
  const found = plan.attributes.find((a) => a.key === attribute && a.type === 'NUMBER');
  return found
    ? { field: `attrs.${attrField(found.key, found.type)}`, own: `a_${found.key}` }
    : null;
}

const matching = (plan: QueryPlan): estypes.QueryDslQueryContainer => ({
  bool: {
    ...matchClause(plan),
    filter: baseFilters(plan),
  },
});

/** Bütün süzgeçleriyle arama (sayımı olmayan istekler: harita). */
export const matchingAll = (plan: QueryPlan): estypes.QueryDslQueryContainer => ({
  bool: { filter: [matching(plan), ...facetFilters(plan).values()] },
});

/**
 * Dağılımın ilk isteği: aynı aramanın toplamı ve alanın aralığı. Aralık kendi süzgeci hariç
 * hesaplanır (tutamaç dışarı da çekilebilsin); `high` uçuk değerleri ayırmak için.
 */
export function buildRangeStatsQuery(
  plan: QueryPlan,
  attribute: string,
): Omit<estypes.SearchRequest, 'index'> | null {
  const target = distributionField(plan, attribute);
  if (!target) return null;
  const filters = facetFilters(plan);
  return {
    query: matching(plan),
    ...(filters.size > 0 ? { post_filter: allExcept(filters, null) } : {}),
    aggs: {
      own: {
        filter: allExcept(filters, target.own),
        aggs: {
          stats: { stats: { field: target.field } },
          high: { percentiles: { field: target.field, percents: [98], keyed: false } },
        },
      },
    },
    size: 0,
    track_total_hits: TOTAL_HITS_LIMIT,
  };
}

/** İkinci istek: verilen kenarlar arasındaki ilan sayıları. Son aralığın üst sınırı açıktır. */
export function buildBucketsQuery(
  plan: QueryPlan,
  attribute: string,
  edges: readonly number[],
): Omit<estypes.SearchRequest, 'index'> {
  const target = distributionField(plan, attribute)!;
  const ranges = edges
    .slice(0, -1)
    .map((from, i) => (i === edges.length - 2 ? { from } : { from, to: edges[i + 1]! }));
  return {
    query: matching(plan),
    aggs: {
      own: {
        filter: allExcept(facetFilters(plan), target.own),
        aggs: { ranges: { range: { field: target.field, keyed: false, ranges } } },
      },
    },
    size: 0,
    track_total_hits: false,
  };
}

/** 1, 2, 5 ile başlayan en küçük yuvarlak adım (`at least` değerinden küçük değil). */
function roundStep(atLeast: number): number {
  const power = 10 ** Math.floor(Math.log10(atLeast));
  const factor = [1, 2, 5, 10].find((f) => f * power >= atLeast * (1 - 1e-9)) ?? 10;
  return factor * power;
}

/**
 * Çubukların kenarları: yuvarlak adımlı, en çok 24 aralık. En büyük değer ilanların %98'inden
 * çok uzaktaysa (yanlış yazılmış fiyat, koleksiyon aracı) son aralık ona kadar uzar; diğer
 * çubuklar ezilmez.
 */
export function distributionEdges(range: {
  readonly min: number;
  readonly max: number;
  /** İlanların %98'inin altında kaldığı değer. */
  readonly high: number;
}): number[] {
  const { min, max, high } = range;
  const tail = high > min && max - min > 2 * (high - min);
  const top = tail ? high : max;
  const limit = tail ? DISTRIBUTION_BUCKETS - 1 : DISTRIBUTION_BUCKETS;
  const whole = Number.isInteger(min) && Number.isInteger(max);
  // Kayan noktanın küsuratı (4,2 / 0,1) aralığı bir adım kaydırmasın.
  const clean = (value: number) => Number(value.toPrecision(12));
  let step = top > min ? roundStep((top - min) / limit) : 1;
  if (whole) step = Math.max(1, step);
  for (;;) {
    const first = Math.floor(min / step + 1e-9);
    const count = Math.floor(top / step + 1e-9) - first + 1;
    if (count <= limit) {
      const edges = Array.from({ length: count + 1 }, (_, i) => clean((first + i) * step));
      return tail && max > edges.at(-1)! ? [...edges, max] : edges;
    }
    step = roundStep(step * 1.5);
  }
}

export interface FacetBuckets {
  readonly kind: 'terms';
  readonly buckets: readonly { readonly value: string; readonly count: number }[];
}
export interface FacetStats {
  readonly kind: 'stats';
  readonly min: number | null;
  readonly max: number | null;
}

export interface SearchResult {
  readonly total: { readonly value: number; readonly exact: boolean };
  readonly hits: readonly CardSource[];
  readonly nextCursor: string | null;
  readonly categories: ReadonlyMap<string, number>;
  readonly price: FacetStats;
  readonly attributes: ReadonlyMap<string, FacetBuckets | FacetStats>;
  /** Bütün düzeylerde kategori sayıları (yalnızca `plan.focus` ile). */
  readonly focus?: { readonly total: number; readonly counts: ReadonlyMap<string, number> };
}

type Agg = {
  doc_count?: number;
  stats?: { min: number | null; max: number | null };
  inner?: {
    min?: number | null;
    max?: number | null;
    buckets?: { key: string | number; key_as_string?: string; doc_count: number }[];
  };
  terms?: { buckets: { key: string; doc_count: number }[] };
};

function readTotal(response: estypes.SearchResponse<CardSource>): SearchResult['total'] {
  const total = response.hits.total;
  return typeof total === 'number'
    ? { value: total, exact: true }
    : { value: total?.value ?? 0, exact: total?.relation !== 'gte' };
}

/** `buildRangeStatsQuery` yanıtı: toplam, alanın aralığı ve ilanların %98'inin altındaki değer. */
export function readRangeStats(response: estypes.SearchResponse<CardSource>) {
  const own = (response.aggregations?.own ?? {}) as {
    doc_count?: number;
    stats?: { count: number; min: number | null; max: number | null };
    high?: { values?: { value: number | null }[] };
  };
  const empty = !own.stats?.count;
  return {
    total: readTotal(response),
    min: empty ? null : own.stats!.min,
    max: empty ? null : own.stats!.max,
    high: own.high?.values?.[0]?.value ?? null,
    /** Alanı boş ilanlar: bu alanın süzgeci açılınca görünmezler. */
    missing: (own.doc_count ?? 0) - (own.stats?.count ?? 0),
  };
}

/** `buildBucketsQuery` yanıtı: kenar çiftleri ve sayıları. */
export function readBuckets(
  response: estypes.SearchResponse<CardSource>,
  edges: readonly number[],
): { readonly from: number; readonly to: number; readonly count: number }[] {
  const own = (response.aggregations?.own ?? {}) as {
    ranges?: { buckets: { from?: number; doc_count: number }[] };
  };
  const counts = new Map((own.ranges?.buckets ?? []).map((b) => [b.from, b.doc_count]));
  return edges
    .slice(0, -1)
    .map((from, i) => ({ from, to: edges[i + 1]!, count: counts.get(from) ?? 0 }));
}

/** Elasticsearch yanıtı → sonuç (ham kart verisi ve sayımlar). */
export function readSearchResponse(
  plan: QueryPlan,
  built: BuiltQuery,
  response: estypes.SearchResponse<CardSource>,
): SearchResult {
  const total = readTotal(response);
  const hits = response.hits.hits;
  const last = hits.at(-1);
  const more = !total.exact || built.from + hits.length < total.value;
  const nextCursor =
    hits.length === built.size && more && last?.sort
      ? encodeCursor(built.sortKey, last.sort, built.origin)
      : null;

  const aggs = (response.aggregations ?? {}) as Record<string, Agg>;
  const counts = (agg: Agg | undefined) =>
    new Map((agg?.terms?.buckets ?? []).map((b) => [String(b.key), b.doc_count]));
  const categories = counts(aggs.cat);
  const priceStats = aggs.price?.stats;
  const attributes = new Map<string, FacetBuckets | FacetStats>();
  for (const attribute of plan.attributes) {
    const inner = aggs[`a_${attribute.key}`]?.inner;
    if (!inner) continue;
    attributes.set(
      attribute.key,
      attribute.type === 'NUMBER'
        ? { kind: 'stats', min: inner.min ?? null, max: inner.max ?? null }
        : {
            kind: 'terms',
            buckets: (inner.buckets ?? []).map((b) => ({
              value: b.key_as_string ?? String(b.key),
              count: b.doc_count,
            })),
          },
    );
  }
  return {
    total,
    hits: hits.map((h) => h._source!).filter(Boolean),
    nextCursor,
    categories,
    price: { kind: 'stats', min: priceStats?.min ?? null, max: priceStats?.max ?? null },
    attributes,
    ...(plan.focus && aggs.focus
      ? { focus: { total: aggs.focus.doc_count ?? 0, counts: counts(aggs.focus) } }
      : {}),
  };
}
