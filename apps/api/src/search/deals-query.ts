import type { estypes } from '@elastic/elasticsearch';
import { WORLD_IDS, type MarketConfig, type WorldId } from '@argus/config';
import { CARD_SOURCE, type CardSource } from './search-query.js';

const DAY_MS = 86_400_000;

export type DealRules = MarketConfig['listing']['weeklyDeals'];

/** Dünyanın aramadaki sınırı: kök kategorileri; mağaza dünyasında gösterilmeyen kökler. */
export interface DealWorlds {
  readonly roots: Readonly<Record<Exclude<WorldId, 'stores'>, readonly string[]>>;
  readonly storesExcluded: readonly string[];
  /** Hiçbir sekmede gösterilmeyen kökler (iş ilanları, hayvanlar). */
  readonly excluded: readonly string[];
}

export interface DealsInput {
  readonly rules: DealRules;
  /** Fiyat düşüşünün belgede sürdüğü gün (`stores.priceDrop.windowDays`). */
  readonly windowDays: number;
  readonly worlds: DealWorlds;
  readonly world?: WorldId;
  readonly page: number;
  readonly size: number;
  /** Satıcı başına tek ilan: kısa şeritte bütün yerleri bir satıcı kaplamasın. */
  readonly distinct?: boolean;
}

function worldFilter(world: WorldId, worlds: DealWorlds): estypes.QueryDslQueryContainer {
  if (world !== 'stores') return { terms: { categoryPath: [...worlds.roots[world]] } };
  return {
    bool: {
      filter: [{ range: { storeUntil: { gt: 'now' } } }],
      must_not: [{ terms: { categoryPath: [...worlds.storesExcluded] } }],
    },
  };
}

/**
 * Haftanın fırsatları (ADR-0131): son `days` günde fiyatı gerçekten düşen fotoğraflı ilanlar, en
 * büyük düşüş başta. Düşüşün günü belgede ayrı durmaz: bitişi (`dropUntil`) düşüşten `windowDays`
 * gün sonradır. Dünya `post_filter` ile seçilir, sekme sayıları bütün fırsatlardan gelir.
 */
export function buildDealsQuery(
  input: DealsInput,
  now: Date,
): Omit<estypes.SearchRequest, 'index'> {
  const { rules, windowDays, worlds, world, page, size } = input;
  const remaining = Math.max(0, windowDays - rules.days);
  return {
    query: {
      bool: {
        filter: [
          {
            range: {
              dropUntil: { gt: new Date(now.getTime() + remaining * DAY_MS).toISOString() },
            },
          },
          { range: { dropPercent: { gte: rules.minPercent } } },
          { range: { photoCount: { gte: 1 } } },
        ],
        must_not: [{ terms: { categoryPath: [...worlds.excluded] } }],
      },
    },
    ...(world ? { post_filter: worldFilter(world, worlds) } : {}),
    ...(input.distinct ? { collapse: { field: 'sellerId' } } : {}),
    aggs: {
      best: { max: { field: 'dropPercent' } },
      ...Object.fromEntries(
        WORLD_IDS.map((id) => [`w_${id}`, { filter: worldFilter(id, worlds) }] as const),
      ),
    },
    sort: [
      // Alanı olmayan eski dizinde (yeniden kurulana kadar) sorgu hata vermez, boş döner.
      { dropPercent: { order: 'desc', unmapped_type: 'short' } },
      { publishedAt: 'desc' },
      { id: 'asc' },
    ],
    from: (page - 1) * size,
    size,
    track_total_hits: true,
    _source: [...CARD_SOURCE],
  };
}

export interface DealsResult {
  readonly hits: readonly CardSource[];
  /** Seçili dünyadaki fırsat sayısı. */
  readonly total: number;
  /** Bütün fırsatların en büyük düşüşü (yüzde); fırsat yoksa null. */
  readonly best: number | null;
  readonly worlds: Readonly<Record<WorldId, number>>;
}

export function readDeals(
  response: Pick<estypes.SearchResponse<CardSource>, 'hits' | 'aggregations'>,
): DealsResult {
  const aggs = (response.aggregations ?? {}) as unknown as Record<
    string,
    { value?: number | null; doc_count?: number } | undefined
  >;
  const total = response.hits.total;
  return {
    hits: response.hits.hits.flatMap((hit) => (hit._source ? [hit._source] : [])),
    total: typeof total === 'number' ? total : (total?.value ?? 0),
    best: aggs.best?.value ?? null,
    worlds: Object.fromEntries(
      WORLD_IDS.map((id) => [id, aggs[`w_${id}`]?.doc_count ?? 0]),
    ) as Record<WorldId, number>,
  };
}
