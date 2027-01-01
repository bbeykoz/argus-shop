import type { estypes } from '@elastic/elasticsearch';
import {
  cardFieldsForCategoryKey,
  cardSpecsForCategoryKey,
  columnsForCategoryKey,
  DEALS_EXCLUDED_ROOTS,
  getMarketConfig,
  STORE_SHELF_EXCLUDED_ROOTS,
  STORES_EXCLUDED_ROOTS,
  UNIT_PRICE,
  unitPriceMinor,
  WORLD_IDS,
  WORLDS,
  type CardField,
  type CardSpecKey,
  type WorldId,
} from '@argus/config';
import { foldForComparison, slugify } from '@argus/i18n';
import { decodeId, type Locale, type Market } from '@argus/types';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { CatalogService, type CategoryNode, type FacetSchema } from '../catalog/catalog.service.js';
import { AppException } from '../common/app.exception.js';
import { variantKey } from '../listings/listing-photos.js';
import { PhotoSearchService } from '../photo-search/photo-search.service.js';
import { PlacesService } from '../places/places.service.js';
import { highlightsAt, rotationSeed } from '../promotions/promotion-plan.js';
import { StorageService } from '../storage/storage.service.js';
import { StoreSignalsService, type StoreSignal } from '../stores/store-signals.service.js';
import { buildDealsQuery, readDeals, type DealWorlds } from './deals-query.js';
import { DigitalCardsService } from './digital-cards.service.js';
import { PlaceMatcher } from './place-matcher.js';
import { attrField } from './search-document.js';
import { focusCategory } from './search-focus.js';
import { SearchIndexService } from './search-index.service.js';
import {
  buildBucketsQuery,
  buildPromotedQuery,
  buildRangeStatsQuery,
  buildSearchQuery,
  distributionEdges,
  InvalidCursorError,
  readBuckets,
  readRangeStats,
  readSearchResponse,
  type BuiltQuery,
  type CardSource,
  type QueryPlan,
} from './search-query.js';
import {
  buildMapQuery,
  drawnDistricts,
  mapDistricts,
  mapPlaces,
  readMapCounts,
} from './search-map.js';
import type { SearchParams } from './search.schemas.js';

const SUGGEST_CATEGORIES = 5;
const SUGGEST_QUERIES = 5;
const CATEGORY_CACHE_MS = 60_000;

interface FacetViewBase {
  readonly key: string;
  readonly type: string;
  readonly name: string;
  readonly unit: string | null;
  readonly dependsOn: string | null;
}
/** Süzgeç: seçimli ve evet/hayır alanlarda değer sayıları, sayı alanında aralık. */
export type FacetView =
  | (FacetViewBase & {
      readonly buckets: readonly {
        readonly value: string;
        readonly label: string | null;
        readonly count: number;
      }[];
    })
  | (FacetViewBase & { readonly min: number | null; readonly max: number | null });

/** Tablo görünümü sütunu (giydirme b1): ad ve birim kategori şemasından, çeviriyle. */
export interface TableColumn {
  readonly key: string;
  readonly name: string;
  readonly unit: string | null;
  /** Karşılaştırmada hangi yön iyi; yönsüz sütunda `null`. */
  readonly better: 'lower' | 'higher' | null;
}
type ColumnDef = TableColumn & { readonly field: string };
type Summary = Record<string, string | number>;
type Summarize = (hit: CardSource) => Summary;
type CardFacts = Partial<Record<CardField, string>>;
/** Kartın bilgi satırı, gösterim sırasıyla; seçimde etiket, sayıda sayı (birimi istemci yazar). */
type CardSpecs = { readonly key: CardSpecKey; readonly value: string | number }[];

const fold = (text: string) => foldForComparison(text).toLowerCase();

interface SuggestCategory {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  /** Üst kategorilerin adları (kökten). */
  readonly parents: readonly string[];
  /** Kategorinin adres parçaları (kökten kendisine). */
  readonly path: readonly string[];
  readonly folded: string;
}

/**
 * Herkese açık arama (ADR-0020): sorguyu yorumlar (yer adı), Elasticsearch'e sorar, sonucu
 * kart ve süzgeç sayımlarına çevirir. Dizinde yalnızca herkese açık ilanlar vardır (ADR-0019).
 */
/** Sinyali henüz hesaplanmamış (ya da yeni bitmiş) mağaza. */
const NO_SIGNAL: StoreSignal = {
  rating: null,
  reviewCount: 0,
  verified: false,
  fast: false,
  sales: 0,
  level: null,
};

/** Süren gerçek fiyat düşüşünün önceki fiyatı; süresi dolduysa null. */
const previousPrice = (hit: CardSource, now: Date) =>
  hit.dropFromMinor && hit.dropUntil && new Date(hit.dropUntil) > now
    ? { amountMinor: hit.dropFromMinor, currency: hit.currency }
    : null;

/**
 * Mağaza ürününün kart bilgileri (giydirme d3): satış adedi, süren fiyat düşüşünün önceki fiyatı ve
 * stok. Kalan adet yalnızca azaldıysa söylenir; stoksuz (tek) üründe `stock` null.
 */
function shelfFacts(hit: CardSource, lowAt: number, now: Date) {
  const stock = hit.stock ?? null;
  return {
    soldCount: hit.soldCount ?? 0,
    previousPrice: previousPrice(hit, now),
    stock: stock === null ? null : { left: stock <= lowAt ? stock : null },
  };
}

/** Satılık emlakta metrekare fiyatı (giydirme b4); diğer ilanda alan hiç yok. */
function unitPrice(hit: CardSource, categoryKey = '') {
  const area = hit.attrs?.[attrField(UNIT_PRICE.attribute, 'NUMBER')!];
  const amountMinor = unitPriceMinor(categoryKey, hit.priceMinor, area);
  return amountMinor === null ? {} : { unitPrice: { amountMinor, currency: hit.currency } };
}

@Injectable()
export class SearchService {
  private readonly logger = new Logger(SearchService.name);
  private readonly matchers = new Map<Market, Promise<PlaceMatcher>>();
  private readonly suggestCategories = new Map<
    string,
    { at: number; rows: Promise<SuggestCategory[]> }
  >();

  constructor(
    private readonly index: SearchIndexService,
    private readonly catalog: CatalogService,
    private readonly places: PlacesService,
    private readonly storage: StorageService,
    private readonly signals: StoreSignalsService,
    private readonly digital: DigitalCardsService,
    private readonly photos: PhotoSearchService,
  ) {}

  /**
   * `publishedAfter`: yalnızca bu andan sonra yayınlananlar (kayıtlı arama özeti, sunucu içi).
   */
  async search(
    market: Market,
    locale: Locale,
    params: SearchParams,
    options: { readonly publishedAfter?: Date } = {},
  ) {
    const [{ plan, facets, children, interpreted }, categoryKeys] = await Promise.all([
      this.plan(market, locale, params, options.publishedAfter),
      params.category ? this.catalog.categoryKeys(market, params.category) : [],
    ]);
    const columns = facets ? tableColumns(facets, categoryKeys[0] ?? '') : [];
    const built = this.build(plan);
    // Öne çıkanlar bandı yalnızca ilk sayfada (kayıtlı arama özetinde yok).
    const firstPage = !params.cursor && (params.page ?? 1) === 1 && !options.publishedAfter;
    const [response, promoted] = await Promise.all([
      this.run(market, built),
      firstPage ? this.promoted(market, 'topUntil', plan) : [],
    ]);
    const result = readSearchResponse(plan, built, response);
    const summarize =
      facets && columns.length > 0
        ? await summarizer(facets, columns, [...result.hits, ...promoted])
        : undefined;

    const [items, promotedCards, attributes, place, focus] = await Promise.all([
      this.cards(market, locale, result.hits, summarize),
      this.cards(market, locale, promoted, summarize),
      facets ? this.facetViews(market, locale, facets, result) : [],
      interpreted ? this.places.shortName(market, locale, interpreted.placeId) : null,
      result.focus
        ? this.catalog
            .tree(market, locale)
            .then((roots) => focusCategory(roots, result.focus!.counts, result.focus!.total))
        : null,
    ]);
    return {
      total: result.total,
      items,
      page: params.cursor ? null : (params.page ?? 1),
      size: built.size,
      nextCursor: result.nextCursor,
      /** Ücretli öne çıkarılmış ilanlar (sonuçların üstünde, "öne çıkan" etiketiyle). */
      promoted: promotedCards,
      interpreted: interpreted && { ...interpreted, place },
      /** Tablo görünümü sütunları: yalnızca sütun tanımı olan kategoride (giydirme b1). */
      ...(columns.length > 0
        ? { columns: columns.map(({ key, name, unit, better }) => ({ key, name, unit, better })) }
        : {}),
      facets: {
        categories: children
          .map((c) => ({ ...c, count: result.categories.get(c.id) ?? 0 }))
          .filter((c) => c.count > 0),
        price: { min: result.price.min, max: result.price.max },
        attributes,
        /** Metin aramasının hedeflediği kategori: süzgeçleri arama sayfasında gösterilir. */
        ...(focus ? { focus } : {}),
      },
    };
  }

  /**
   * Aralık seçicinin dağılımı (giydirme b3): aynı aramanın toplamı, alanın aralığı ve çubuklar.
   * Aralık ve çubuklar alanın kendi süzgecini saymaz.
   */
  async distribution(market: Market, locale: Locale, attribute: string, params: SearchParams) {
    const { plan } = await this.plan(market, locale, params);
    const request = buildRangeStatsQuery(plan, attribute);
    if (!request) {
      throw new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, {
        fields: [{ field: 'attribute', code: 'invalidAttribute' }],
      });
    }
    const response = await this.run(market, { request });
    const { total, min, max, high, missing } = readRangeStats(response);
    if (min === null || max === null) return { total, min: null, max: null, missing, buckets: [] };
    const edges = distributionEdges({ min, max, high: high ?? max });
    const counted = await this.run(market, { request: buildBucketsQuery(plan, attribute, edges) });
    return { total, min, max, missing, buckets: readBuckets(counted, edges) };
  }

  /**
   * Haritada arama (giydirme b4, ADR-0105): aynı aramanın ilçe başına ilan sayısı ve en düşük
   * fiyatı. İlan kimliği ya da kesin konum dönmez. Çizilen alan (ADR-0142) sayımı daraltmaz,
   * `area` içinde kalan ilçeleri söyler: yeniden çizerken dışarıdaki ilçeler de sayılabilir.
   */
  async map(market: Market, locale: Locale, params: SearchParams) {
    const [{ plan: narrowed }, rows] = await Promise.all([
      this.plan(market, locale, params),
      this.places.list(market),
    ]);
    const { placeIds: area, ...plan } = narrowed;
    const districts = mapDistricts(rows).map((row) => row.id);
    const response = await this.run(market, { request: buildMapQuery(plan, districts) });
    const { total, unplaced, places } = readMapCounts(response);
    const { currency } = getMarketConfig(market);
    return {
      total,
      unplaced,
      places: mapPlaces(rows, places, currency, locale),
      ...(area ? { area } : {}),
    };
  }

  /** Sorgunun çözülmüş hâli: bölüm, kategori şeması, yer yorumu, satıcı kapsamı. */
  private async plan(market: Market, locale: Locale, params: SearchParams, publishedAfter?: Date) {
    // Bölümde sayımlar kök kategorilerin değil, bölümün seçeneklerinindir (giydirme d4).
    const department = params.department
      ? await this.catalog.department(market, locale, params.department)
      : null;
    const [facets, children] = await Promise.all([
      params.category ? this.catalog.facetSchema(market, locale, params.category) : null,
      department && !params.category
        ? department
        : this.catalog.children(market, locale, params.category ?? null),
    ]);
    if (params.place && !(await this.places.find(market, params.place))) {
      throw new AppException('listing.errors.placeNotFound', HttpStatus.NOT_FOUND);
    }

    let text = params.q || null;
    let placeId = params.place ?? null;
    let interpreted: { readonly placeId: string; readonly text: string } | null = null;
    const placeIds = params.drawn
      ? drawnDistricts(await this.places.list(market), params.drawn)
      : undefined;
    if (text && !placeId && !placeIds && !params.near && params.interpret !== false) {
      const match = (await this.matcher(market)).match(text);
      if (match) {
        placeId = match.placeId;
        text = match.rest || null;
        interpreted = { placeId, text: match.rest };
      }
    }
    const origin = params.near ?? (placeId ? await this.places.coordinates(market, placeId) : null);
    const sellerIds = await this.sellerScope(market, params);
    const similarTo = params.similarTo
      ? await this.photos.vector(market, params.similarTo)
      : undefined;
    // Mağazalara gözatınca oyun, ev, araç ve hizmet gelmez: kendi dünyaları var. Kategori seçen,
    // adıyla arayan ya da mağazanın kendi sayfasına giren onu bulur.
    const excludedCategories =
      params.store && !params.category && !params.q
        ? await this.catalog.idsByKeys(market, STORE_SHELF_EXCLUDED_ROOTS)
        : [];

    const plan: QueryPlan = {
      params,
      text,
      ...(similarTo ? { similarTo } : {}),
      placeId,
      ...(placeIds ? { placeIds } : {}),
      origin,
      attributes: facets?.attributes ?? [],
      childCategories: children.map((c) => c.id),
      ...(text && !params.category && !department && !similarTo && !publishedAfter
        ? { focus: true }
        : {}),
      ...(publishedAfter ? { publishedAfter } : {}),
      ...(sellerIds ? { sellerIds } : {}),
      ...(excludedCategories.length > 0 ? { excludedCategories } : {}),
      ...(department ? { includedCategories: department.map((c) => c.id) } : {}),
    };
    return { plan, facets, children, interpreted };
  }

  /** Vitrin: ana sayfada bütün market, bölüm sayfasında (ör. dijital) yalnızca o kategori ağacı. */
  async showcase(market: Market, locale: Locale, category?: string, size?: number) {
    return {
      items: await this.cards(
        market,
        locale,
        await this.promoted(market, 'showcaseUntil', undefined, category, size),
      ),
    };
  }

  /**
   * Haftanın fırsatları (ADR-0131): bütün dünyalarda son günlerde fiyatı gerçekten düşen ilanlar.
   * Kapalı markette boş döner.
   */
  async deals(
    market: Market,
    locale: Locale,
    query: {
      readonly world?: WorldId | undefined;
      readonly page: number;
      readonly size: number;
      readonly distinct: boolean;
    },
  ) {
    const { listing, stores } = getMarketConfig(market);
    const { page, size, distinct, world } = query;
    if (!listing.weeklyDeals.enabled) {
      const worlds = Object.fromEntries(WORLD_IDS.map((id) => [id, 0])) as Record<WorldId, number>;
      return { items: [], total: 0, best: null, worlds, page, size };
    }
    const now = new Date();
    const request = buildDealsQuery(
      {
        rules: listing.weeklyDeals,
        windowDays: stores.priceDrop.windowDays,
        worlds: await this.dealWorlds(market),
        ...(world ? { world } : {}),
        page,
        size,
        distinct,
      },
      now,
    );
    const { hits, ...counts } = readDeals(await this.run(market, { request }));
    const cards = await this.cards(market, locale, hits);
    return {
      items: cards.map((card, i) => {
        const { coverKey } = hits[i]!;
        return {
          ...card,
          previousPrice: previousPrice(hits[i]!, now),
          // Kürsünün birincisi geniştir: 320 piksellik kapak orada bulanık durur.
          coverMedium: coverKey ? this.storage.publicUrl(variantKey(coverKey, 800)) : null,
        };
      }),
      ...counts,
      page,
      size,
    };
  }

  /** Dünyaların bu markette açık kök kategorileri. */
  private async dealWorlds(market: Market): Promise<DealWorlds> {
    const roots = async (id: WorldId) =>
      this.catalog.idsByKeys(market, WORLDS.find((world) => world.id === id)!.rootKeys);
    const [classifieds, secondhand, games, storesExcluded, excluded] = await Promise.all([
      roots('classifieds'),
      roots('secondhand'),
      roots('games'),
      this.catalog.idsByKeys(market, STORES_EXCLUDED_ROOTS),
      this.catalog.idsByKeys(market, DEALS_EXCLUDED_ROOTS),
    ]);
    return { roots: { classifieds, secondhand, games }, storesExcluded, excluded };
  }

  /**
   * Öne çıkan ilanlar. Bant ve vitrin yardımcıdır: arama motoru yanıt vermezse boş döner,
   * asıl sonuçlar etkilenmez.
   */
  private async promoted(
    market: Market,
    field: 'topUntil' | 'showcaseUntil',
    plan?: QueryPlan,
    category?: string,
    size?: number,
  ): Promise<CardSource[]> {
    const { promotions } = getMarketConfig(market);
    const now = new Date();
    try {
      const response = await this.index.client.search<CardSource>({
        index: this.index.alias(market),
        ...buildPromotedQuery(
          {
            field,
            size: size ?? (field === 'topUntil' ? promotions.topBandSize : promotions.showcaseSize),
            seed: rotationSeed(now, promotions.rotationMinutes),
            ...(plan ? { plan } : {}),
            ...(category ? { category } : {}),
          },
          now,
        ),
      });
      return response.hits.hits.flatMap((h) => (h._source ? [h._source] : []));
    } catch (error) {
      this.logger.warn(`Öne çıkanlar (${market}) okunamadı: ${(error as Error).message}`);
      return [];
    }
  }

  /** Arama kutusu önerileri: kategori adları ve ilan başlıkları (harf harf yazarken). */
  async suggest(market: Market, locale: Locale, q: string) {
    const folded = fold(q);
    const categories = folded
      ? (await this.categoriesForSuggest(market, locale))
          .filter((c) => c.folded.startsWith(folded) || c.folded.includes(` ${folded}`))
          .slice(0, SUGGEST_CATEGORIES)
          .map(({ folded: _, ...c }) => c)
      : [];
    return { categories, queries: await this.titleSuggestions(market, q) };
  }

  private build(plan: QueryPlan): BuiltQuery {
    try {
      return buildSearchQuery(plan);
    } catch (error) {
      if (!(error instanceof InvalidCursorError)) throw error;
      throw new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, {
        fields: [{ field: 'cursor', code: 'invalidCursor' }],
      });
    }
  }

  private async run(market: Market, built: Pick<BuiltQuery, 'request'>) {
    try {
      return await this.index.client.search<CardSource>({
        index: this.index.alias(market),
        ...built.request,
      });
    } catch (error) {
      this.logger.error(`Arama (${market}) başarısız: ${(error as Error).message}`);
      throw new AppException('common.errors.unavailable', HttpStatus.SERVICE_UNAVAILABLE);
    }
  }

  private matcher(market: Market): Promise<PlaceMatcher> {
    let matcher = this.matchers.get(market);
    if (!matcher) {
      matcher = this.places.list(market).then((rows) => new PlaceMatcher(rows));
      matcher.catch(() => this.matchers.delete(market));
      this.matchers.set(market, matcher);
    }
    return matcher;
  }

  /**
   * Satıcı süzgeci (giydirme d1): mağaza içi arama (`seller`) ile "Yüksek puanlı" ve "Hızlı
   * teslimat" mağazalarının kesişimi. Başka marketin ya da bozuk kimlik boş küme; süzgeç yoksa null.
   */
  private async sellerScope(market: Market, params: SearchParams): Promise<string[] | null> {
    let scope: string[] | null = null;
    const narrow = (ids: readonly string[]) => {
      const current = scope;
      scope = current ? ids.filter((id) => current.includes(id)) : [...ids];
    };
    if (params.seller !== undefined) {
      const decoded = decodeId(params.seller);
      narrow(decoded && decoded.market === market ? [decoded.uuid] : []);
    }
    if (params.topRated) narrow(await this.signals.qualifying(market, 'topRated'));
    if (params.fast) narrow(await this.signals.qualifying(market, 'fast'));
    return scope;
  }

  /** Arama kartı: ilan listeleriyle aynı biçim (`ListingsService.cards`). */
  private async cards(
    market: Market,
    locale: Locale,
    hits: readonly CardSource[],
    summarize?: Summarize,
  ) {
    const now = new Date();
    const { lowAt } = getMarketConfig(market).stores.stock;
    const storeActive = (hit: CardSource) =>
      Boolean(hit.storeSlug && hit.storeName && hit.storeUntil && new Date(hit.storeUntil) > now);
    const [factsOf, keys, signals, digital] = await Promise.all([
      this.cardFacts(market, locale, hits),
      this.catalog.keysById(
        market,
        hits.map((hit) => hit.categoryId),
      ),
      this.signals.forSellers(market, [
        ...new Set(hits.filter(storeActive).map((hit) => hit.sellerId)),
      ]),
      this.digital.forHits(market, locale, hits),
    ]);
    return Promise.all(
      hits.map(async (hit) => ({
        id: hit.id,
        slug: slugify(hit.title),
        title: hit.title,
        status: 'ACTIVE' as const,
        price:
          hit.priceMinor === null ? null : { amountMinor: hit.priceMinor, currency: hit.currency },
        ...unitPrice(hit, keys.get(hit.categoryId)),
        cover: hit.coverKey ? this.storage.publicUrl(variantKey(hit.coverKey, 320)) : null,
        place: hit.placeId ? await this.places.shortName(market, locale, hit.placeId) : [],
        safePayment: hit.safePayment,
        publishedAt: hit.publishedAt,
        highlights: highlightsAt(
          {
            urgent: hit.urgentUntil ?? null,
            bold: hit.boldUntil ?? null,
            frame: hit.frameUntil ?? null,
          },
          now,
        ),
        // Mağaza sinyalleri (giydirme d1): tik, puan, yorum sayısı, hızlı teslimat.
        store:
          storeActive(hit) && hit.storeSlug && hit.storeName
            ? {
                slug: hit.storeSlug,
                name: hit.storeName,
                ...(signals.get(hit.sellerId) ?? NO_SIGNAL),
              }
            : null,
        /** Satır önizlemesi (en fazla 5); eski belgede yalnızca kapak. */
        photos: (hit.photoKeys ?? (hit.coverKey ? [hit.coverKey] : [])).map((key) =>
          this.storage.publicUrl(variantKey(key, 320)),
        ),
        ...(summarize ? { summary: summarize(hit) } : {}),
        hasVideo: hit.hasVideo ?? false,
        favoriteCount: hit.favoriteCount ?? 0,
        freeShipping: hit.freeShipping ?? false,
        ...(storeActive(hit) ? shelfFacts(hit, lowAt, now) : {}),
        ...factsOf(hit),
        // Dijital ilan (giydirme e2): teslim süresi, oyunu, türü ve satıcısı.
        ...digital.get(hit.id),
      })),
    );
  }

  /**
   * Ürün kartı bilgileri (giydirme c): kökü `CARD_FIELDS`'te olan ilanda marka, durum ve beden;
   * `CARD_SPECS`'te olanda bilgi satırı (yıl, km, oda, m²). Seçim etiketleri kategoriden bağımsız
   * tek sorguda; diğer ilanlarda `facts` ve `specs` yok.
   */
  private async cardFacts(
    market: Market,
    locale: Locale,
    hits: readonly CardSource[],
  ): Promise<(hit: CardSource) => { facts?: CardFacts; specs?: CardSpecs }> {
    const roots = await this.catalog.keysById(
      market,
      hits.flatMap((hit) => hit.categoryPath?.slice(0, 1) ?? []),
    );
    const rootOf = (hit: CardSource) => roots.get(hit.categoryPath?.[0] ?? '') ?? '';
    const fieldsOf = (hit: CardSource) => cardFieldsForCategoryKey(rootOf(hit));
    const specsOf = (hit: CardSource) =>
      cardSpecsForCategoryKey(rootOf(hit)).flatMap(({ key, type }) => {
        const value = hit.attrs?.[attrField(key, type)!];
        return typeof value === 'string' || typeof value === 'number' ? [{ key, value }] : [];
      });
    const wanted = new Map<string, string[]>();
    for (const hit of hits) {
      for (const field of fieldsOf(hit)) {
        const value = hit.attrs?.[`k_${field}`];
        if (typeof value !== 'string') continue;
        wanted.set(field, [...(wanted.get(field) ?? []), value]);
      }
      for (const { key, value } of specsOf(hit)) {
        if (typeof value === 'string') wanted.set(key, [...(wanted.get(key) ?? []), value]);
      }
    }
    const labels = await this.catalog.optionLabels(market, locale, wanted);
    return (hit) => {
      const fields = fieldsOf(hit);
      const specs = specsOf(hit).map(({ key, value }) => ({
        key,
        value: typeof value === 'string' ? (labels.get(key)?.get(value) ?? value) : value,
      }));
      if (fields.length === 0) return specs.length > 0 ? { specs } : {};
      const facts: CardFacts = {};
      for (const field of fields) {
        const value = hit.attrs?.[`k_${field}`];
        if (typeof value === 'string') facts[field] = labels.get(field)?.get(value) ?? value;
      }
      if (fields.includes('brand') && hit.brand) facts.brand = hit.brand;
      return { facts };
    };
  }

  private async facetViews(
    market: Market,
    locale: Locale,
    facets: FacetSchema,
    result: ReturnType<typeof readSearchResponse>,
  ): Promise<FacetView[]> {
    const wanted = new Map<string, string[]>();
    for (const [key, facet] of result.attributes) {
      if (facet.kind === 'terms')
        wanted.set(
          key,
          facet.buckets.map((b) => b.value),
        );
    }
    const labels = await facets.labels(wanted);
    // Alt kategoride kendi seçenekleri olan alan (ör. oyun hesabında teslimat "Hesap devri"): değer
    // üst kategorinin seçeneklerinde yoktur, adı katalogdan aranır.
    const unnamed = new Map(
      [...wanted].flatMap(([key, values]) => {
        const rest = values.filter((value) => !labels.get(key)?.has(value));
        return rest.length > 0 ? [[key, rest] as const] : [];
      }),
    );
    const others = await this.catalog.optionLabels(market, locale, unnamed);
    return facets.attributes.flatMap((attribute): FacetView[] => {
      const facet = result.attributes.get(attribute.key);
      if (!facet) return [];
      const base = {
        key: attribute.key,
        type: attribute.type,
        name: attribute.name,
        unit: attribute.unit,
        dependsOn: attribute.dependsOn,
      };
      if (facet.kind === 'stats') return [{ ...base, min: facet.min, max: facet.max }];
      return [
        {
          ...base,
          buckets: facet.buckets.map((b) => ({
            value: b.value,
            // Evet/hayır etiketleri istemcinin çeviri dosyasında.
            label:
              labels.get(attribute.key)?.get(b.value) ??
              others.get(attribute.key)?.get(b.value) ??
              null,
            count: b.count,
          })),
        },
      ];
    });
  }

  private categoriesForSuggest(market: Market, locale: Locale): Promise<SuggestCategory[]> {
    const key = `${market}:${locale}`;
    const cached = this.suggestCategories.get(key);
    if (cached && Date.now() - cached.at < CATEGORY_CACHE_MS) return cached.rows;
    const rows = this.catalog.tree(market, locale).then((roots) => {
      const flat: SuggestCategory[] = [];
      const walk = (
        nodes: readonly CategoryNode[],
        parents: readonly string[],
        base: readonly string[],
      ) => {
        for (const node of nodes) {
          const path = [...base, node.slug];
          flat.push({
            id: node.id,
            name: node.name,
            slug: node.slug,
            parents,
            path,
            folded: fold(node.name),
          });
          walk(node.children, [...parents, node.name], path);
        }
      };
      walk(roots, [], []);
      return flat;
    });
    rows.catch(() => this.suggestCategories.delete(key));
    this.suggestCategories.set(key, { at: Date.now(), rows });
    return rows;
  }

  /** Başlığı yazılan kelimelerle başlayan ilanlar; erişilemezse öneri yok (arama sürer). */
  private async titleSuggestions(market: Market, q: string): Promise<string[]> {
    let response: estypes.SearchResponse<{ title: string }>;
    try {
      response = await this.index.client.search<{ title: string }>({
        index: this.index.alias(market),
        query: { match_bool_prefix: { title: { query: q, analyzer: 'fold', operator: 'and' } } },
        size: SUGGEST_QUERIES * 3,
        _source: ['title'],
      });
    } catch (error) {
      this.logger.warn(`Arama önerisi (${market}) başarısız: ${(error as Error).message}`);
      return [];
    }
    const seen = new Set<string>();
    const result: string[] = [];
    for (const hit of response.hits.hits) {
      const title = hit._source?.title.trim();
      if (!title || seen.has(fold(title))) continue;
      seen.add(fold(title));
      result.push(title);
      if (result.length === SUGGEST_QUERIES) break;
    }
    return result;
  }
}

/** Kök kategorinin sütunları; kategori şemasında (süzülebilir) olmayan sütun düşer. */
function tableColumns(facets: FacetSchema, rootKey: string): ColumnDef[] {
  return columnsForCategoryKey(rootKey).flatMap((column): ColumnDef[] => {
    const attribute = facets.attributes.find((a) => a.key === column.key);
    const field = attribute && attrField(attribute.key, attribute.type);
    if (!attribute || !field) return [];
    return [
      {
        key: column.key,
        name: attribute.name,
        unit: attribute.unit,
        better: column.better ?? null,
        field,
      },
    ];
  });
}

/** Kart özeti: sütun değerleri; seçim değerleri tek sorguda etikete çevrilir. */
async function summarizer(
  facets: FacetSchema,
  columns: readonly ColumnDef[],
  hits: readonly CardSource[],
): Promise<Summarize> {
  const wanted = new Map<string, string[]>();
  for (const column of columns) {
    if (!column.field.startsWith('k_')) continue;
    const values = new Set<string>();
    for (const hit of hits) {
      for (const v of ([] as unknown[]).concat(hit.attrs?.[column.field] ?? [])) {
        if (typeof v === 'string') values.add(v);
      }
    }
    if (values.size > 0) wanted.set(column.key, [...values]);
  }
  const labels =
    wanted.size > 0 ? await facets.labels(wanted) : new Map<string, Map<string, string>>();
  return (hit) => {
    const summary: Summary = {};
    for (const column of columns) {
      const value = hit.attrs?.[column.field];
      if (typeof value === 'number') summary[column.key] = value;
      else if (typeof value === 'string' || Array.isArray(value)) {
        const label = (v: string) => labels.get(column.key)?.get(v) ?? v;
        summary[column.key] = ([] as string[]).concat(value).map(label).join(', ');
      }
    }
    return summary;
  };
}
