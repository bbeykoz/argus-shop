import type { estypes } from '@elastic/elasticsearch';
import { getMarketConfig, PROPERTY_INDEX_CATEGORIES, type PropertyIndexKind } from '@argus/config';
import { slugify } from '@argus/i18n';
import type { Currency, Locale, Market } from '@argus/types';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { CatalogService } from '../catalog/catalog.service.js';
import { AppException } from '../common/app.exception.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { PlacesService, type PlaceRow } from '../places/places.service.js';
import { roundRough } from '../search/price-insight.js';
import { SearchIndexService } from '../search/search-index.service.js';
import {
  buildIndexQuery,
  readIndexStats,
  type AreaStat,
  type IndexLimits,
  type IndexStats,
} from './index-query.js';
import { changeSince, isoDay, WEEK_MS, weekStart, yearsToPay } from './index-week.js';

const KINDS = Object.keys(PROPERTY_INDEX_CATEGORIES) as PropertyIndexKind[];
/** Ülke kaydının kapsamı; öbürlerinde yer kimliği. */
export const COUNTRY = 'all';
/** Kaydı tutulan en alt düzey: ilçe / община. */
const DEEPEST = 2;
/** Grafiğin en uzun süresi (`historyWeeks` üst sınırı); eskisi silinir. */
const KEEP_WEEKS = 156;
/** Haritanın zeminindeki nokta sayısının üst sınırı. */
const MAX_DOTS = 1_200;
const EMPTY: IndexStats = { total: null, places: new Map() };

interface Amount {
  readonly amountMinor: number;
  readonly currency: Currency;
}

export interface IndexStatView {
  readonly median: Amount;
  /** İlanların ortadaki yarısı bu iki tutar arasındadır. */
  readonly low: Amount;
  readonly high: Amount;
  readonly count: number;
}

export interface IndexAreaView {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly lat: number | null;
  readonly lng: number | null;
  readonly sale: IndexStatView | null;
  readonly rent: IndexStatView | null;
}

export interface PropertyIndexView {
  /** Kökten bu yere; ülkede boş. */
  readonly path: readonly { readonly id: string; readonly name: string; readonly slug: string }[];
  readonly currency: Currency;
  readonly sale: IndexStatView | null;
  readonly rent: IndexStatView | null;
  /** Satılık fiyat kaç yıllık kiraya denk. */
  readonly years: number | null;
  /** Yaklaşık üç aylık değişim (baz puan). */
  readonly change: { readonly sale: number | null; readonly rent: number | null };
  /** Ülkede iller, il ve ilçede o ilin ilçeleri. */
  readonly areas: readonly IndexAreaView[];
  /** Haritanın zemini: en alttaki yerlerin yaklaşık `[boylam, enlem]` merkezleri. */
  readonly dots: readonly (readonly [number, number])[];
  readonly history: readonly {
    readonly week: string;
    readonly sale: number | null;
    readonly rent: number | null;
  }[];
  /** İlanlara gitmek için kategoriler (markette kapalıysa null). */
  readonly categories: { readonly sale: string | null; readonly rent: string | null };
}

const slugOf = (row: PlaceRow) => slugify(row.nameLatin);
const notFound = () => new AppException('listing.errors.placeNotFound', HttpStatus.NOT_FOUND);

/**
 * Emlak endeksi (ADR-0132): yayındaki konut ilanlarının ortanca metrekare fiyatı, yer yer. Bugünkü
 * fiyat arama dizininden, geçmiş haftalık kayıtlardan gelir. İstenen fiyattır, satış fiyatı değil.
 */
@Injectable()
export class PropertyIndexService {
  private readonly logger = new Logger(PropertyIndexService.name);

  constructor(
    private readonly databases: DatabaseRouter,
    private readonly index: SearchIndexService,
    private readonly catalog: CatalogService,
    private readonly places: PlacesService,
  ) {}

  /** `slugs`: boş (ülke), il ya da il ve ilçe. */
  async view(
    market: Market,
    locale: Locale,
    slugs: readonly string[],
    now = new Date(),
  ): Promise<PropertyIndexView> {
    const { priceInsight, currency, timeZone } = getMarketConfig(market);
    const { propertyIndex } = priceInsight;
    if (!propertyIndex.enabled) throw notFound();
    const rows = await this.places.list(market);
    const chain = this.resolve(rows, slugs);
    const place = chain.at(-1);
    // İlçenin altı köy ve mahalledir: orada karşılaştırma için kardeş ilçeler gösterilir.
    const group = place && place.level >= DEEPEST ? chain.at(-2) : place;
    const areas = rows.filter((row) => row.parentId === (group?.id ?? null));
    const week = weekStart(now, timeZone);
    const [ids, points] = await Promise.all([
      this.categoryIds(market),
      this.databases.db(market).propertyIndexPoint.findMany({
        where: {
          scope: place?.id ?? COUNTRY,
          currency,
          week: { gte: new Date(week.getTime() - propertyIndex.historyWeeks * WEEK_MS) },
        },
        orderBy: { week: 'asc' },
      }),
    ]);
    const [sale, rent] = (await Promise.all(
      KINDS.map((kind) =>
        this.stats(market, ids[kind], group?.id ?? null, areas, propertyIndex).catch(
          (error: Error) => {
            this.logger.error(`Emlak endeksi (${market}) okunamadı: ${error.message}`);
            throw new AppException('common.errors.unavailable', HttpStatus.SERVICE_UNAVAILABLE);
          },
        ),
      ),
    )) as [IndexStats, IndexStats];

    const own = (stats: IndexStats) =>
      (place && place !== group ? stats.places.get(place.id) : stats.total) ?? null;
    const view = (stat: AreaStat | null | undefined): IndexStatView | null => {
      if (!stat) return null;
      const amount = (minor: number) => ({ amountMinor: roundRough(minor), currency });
      return {
        median: amount(stat.medianMinor),
        low: amount(stat.lowMinor),
        high: amount(stat.highMinor),
        count: stat.count,
      };
    };
    const pointsOf = (kind: PropertyIndexKind) =>
      points
        .filter((point) => point.kind === kind)
        .map((point) => ({ week: point.week, medianMinor: Number(point.medianMinor) }));
    const history = { SALE: pointsOf('SALE'), RENT: pointsOf('RENT') };
    const nameOf = (row: PlaceRow) => (locale === 'bg' ? row.name : row.nameLatin);
    const collator = new Intl.Collator(locale);
    return {
      path: chain.map((row) => ({ id: row.id, name: nameOf(row), slug: slugOf(row) })),
      currency,
      sale: view(own(sale)),
      rent: view(own(rent)),
      years: yearsToPay(own(sale)?.medianMinor, own(rent)?.medianMinor),
      change: {
        sale: changeSince(history.SALE, own(sale)?.medianMinor, week),
        rent: changeSince(history.RENT, own(rent)?.medianMinor, week),
      },
      areas: areas
        .map((row) => ({
          id: row.id,
          name: nameOf(row),
          slug: slugOf(row),
          lat: row.lat,
          lng: row.lng,
          sale: view(sale.places.get(row.id)),
          rent: view(rent.places.get(row.id)),
        }))
        .sort((a, b) => collator.compare(a.name, b.name)),
      dots: groundDots(rows, group ?? null),
      history: weekly(history.SALE, history.RENT),
      categories: { sale: ids.SALE, rent: ids.RENT },
    };
  }

  /** Fiyatı bilinen yerlerin adres parçaları (site haritası): son iki haftanın kayıtlarından. */
  async listed(market: Market, now = new Date()): Promise<{ readonly items: readonly string[][] }> {
    const { priceInsight, timeZone } = getMarketConfig(market);
    if (!priceInsight.propertyIndex.enabled) return { items: [] };
    const points = await this.databases.db(market).propertyIndexPoint.findMany({
      where: { week: { gte: new Date(weekStart(now, timeZone).getTime() - WEEK_MS) } },
      distinct: ['scope'],
      select: { scope: true },
    });
    const byId = new Map((await this.places.list(market)).map((row) => [row.id, row]));
    const items = points.flatMap(({ scope }) => {
      const row = byId.get(scope);
      if (!row) return [];
      const parent = row.parentId ? byId.get(row.parentId) : undefined;
      return [parent ? [slugOf(parent), slugOf(row)] : [slugOf(row)]];
    });
    return { items: items.sort((a, b) => a.join('/').localeCompare(b.join('/'))) };
  }

  /** Haftanın kaydı: ülke, iller ve ilçeler. Aynı hafta yeniden çalışırsa kayıt yenilenir. */
  async snapshot(market: Market, now = new Date()): Promise<number> {
    const { priceInsight, currency, timeZone } = getMarketConfig(market);
    if (!priceInsight.propertyIndex.enabled) return 0;
    const week = weekStart(now, timeZone);
    const ids = await this.categoryIds(market);
    const places = (await this.places.list(market)).filter((row) => row.level <= DEEPEST);
    const data = (
      await Promise.all(
        KINDS.map(async (kind) => {
          const stats = await this.stats(
            market,
            ids[kind],
            null,
            places,
            priceInsight.propertyIndex,
          );
          const scopes = [
            ...(stats.total ? [[COUNTRY, stats.total] as const] : []),
            ...stats.places,
          ];
          return scopes.map(([scope, stat]) => ({
            scope,
            kind,
            week,
            medianMinor: BigInt(stat.medianMinor),
            currency,
            count: stat.count,
          }));
        }),
      )
    ).flat();
    const { propertyIndexPoint } = this.databases.db(market);
    await this.databases.db(market).$transaction([
      propertyIndexPoint.deleteMany({
        where: {
          OR: [{ week }, { week: { lt: new Date(week.getTime() - KEEP_WEEKS * WEEK_MS) } }],
        },
      }),
      propertyIndexPoint.createMany({ data }),
    ]);
    return data.length;
  }

  private async categoryIds(market: Market): Promise<Record<PropertyIndexKind, string | null>> {
    const [sale, rent] = await Promise.all(
      KINDS.map((kind) => this.catalog.idsByKeys(market, [PROPERTY_INDEX_CATEGORIES[kind]])),
    );
    return { SALE: sale?.[0] ?? null, RENT: rent?.[0] ?? null };
  }

  private async stats(
    market: Market,
    categoryId: string | null,
    placeId: string | null,
    places: readonly PlaceRow[],
    limits: IndexLimits,
  ): Promise<IndexStats> {
    if (!categoryId) return EMPTY;
    const request: Omit<estypes.SearchRequest, 'index'> = buildIndexQuery({
      categoryId,
      currency: getMarketConfig(market).currency,
      placeId,
      placeIds: places.map((row) => row.id),
    });
    const response = await this.index.client.search({
      index: this.index.alias(market),
      ...request,
    });
    return readIndexStats(response, limits);
  }

  private resolve(rows: readonly PlaceRow[], slugs: readonly string[]): PlaceRow[] {
    const chain: PlaceRow[] = [];
    for (const slug of slugs) {
      const parentId = chain.at(-1)?.id ?? null;
      const row = rows.find((r) => r.parentId === parentId && slugOf(r) === slug);
      if (!row) throw notFound();
      chain.push(row);
    }
    return chain;
  }
}

/**
 * Ülkenin ya da ilin biçimini veren noktalar: altındaki en alt düzey yerlerin merkezleri, seyrek.
 * Bölgenin çocukları zaten en alt düzeydeyse (Türkiye'de ilçeler) boştur: haritada kendileri durur.
 */
function groundDots(
  rows: readonly PlaceRow[],
  group: PlaceRow | null,
): (readonly [number, number])[] {
  const deepest = rows.reduce((level, row) => Math.max(level, row.level), 0);
  if (deepest <= (group?.level ?? 0) + 1) return [];
  const byId = new Map(rows.map((row) => [row.id, row]));
  const inside = (row: PlaceRow | undefined): boolean =>
    row !== undefined && (row.id === group?.id || inside(byId.get(row.parentId ?? '')));
  const dots = rows.flatMap((row) =>
    row.level === deepest && row.lat !== null && row.lng !== null && (!group || inside(row))
      ? [[round2(row.lng), round2(row.lat)] as const]
      : [],
  );
  const step = Math.ceil(dots.length / MAX_DOTS);
  return dots.filter((_, i) => i % step === 0);
}

/** İki ondalık: yaklaşık bir kilometre. */
const round2 = (value: number) => Math.round(value * 100) / 100;

/** İki seri aynı haftalarda; kaydı olmayan hafta grafikte boşluktur. */
function weekly(
  sale: readonly { readonly week: Date; readonly medianMinor: number }[],
  rent: readonly { readonly week: Date; readonly medianMinor: number }[],
): PropertyIndexView['history'] {
  const byWeek = (points: typeof sale) =>
    new Map(points.map((point) => [isoDay(point.week), point.medianMinor]));
  const [sales, rents] = [byWeek(sale), byWeek(rent)];
  const times = [...sale, ...rent].map((point) => point.week.getTime());
  if (times.length === 0) return [];
  const first = Math.min(...times);
  const length = Math.round((Math.max(...times) - first) / WEEK_MS) + 1;
  return Array.from({ length }, (_, i) => {
    const week = isoDay(new Date(first + i * WEEK_MS));
    return { week, sale: sales.get(week) ?? null, rent: rents.get(week) ?? null };
  });
}
