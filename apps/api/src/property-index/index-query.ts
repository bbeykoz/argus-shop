import type { estypes } from '@elastic/elasticsearch';
import type { Currency } from '@argus/types';

/** Bir yerin metrekare fiyatı (alt birim): ortanca, ortadaki yarının uçları ve sayılan ilan. */
export interface AreaStat {
  readonly medianMinor: number;
  readonly lowMinor: number;
  readonly highMinor: number;
  readonly count: number;
}

export interface IndexLimits {
  readonly minSample: number;
  readonly minSellers: number;
}

export interface IndexQueryInput {
  readonly categoryId: string;
  readonly currency: Currency;
  /** Yalnızca bu yerin ilanları; ülkede null. */
  readonly placeId: string | null;
  /** Fiyatı ayrıca hesaplanacak yerler. */
  readonly placeIds: readonly string[];
}

const PERCENTS = [25, 50, 75];
const STATS = {
  price: { percentiles: { field: 'areaPriceMinor', percents: PERCENTS } },
  sellers: { cardinality: { field: 'sellerId' } },
} as const satisfies Record<string, estypes.AggregationsAggregationContainer>;

/**
 * Konut ilanlarının metrekare fiyatı, yer yer (ADR-0132). Hesap arama motorunda yapılır: ilanlar
 * tek tek istenmez. `placePath` üst birimleri de taşır, bu yüzden il fiyatı ilçelerdekini kapsar.
 */
export function buildIndexQuery(input: IndexQueryInput): Omit<estypes.SearchRequest, 'index'> {
  const { categoryId, currency, placeId, placeIds } = input;
  return {
    query: {
      bool: {
        filter: [
          { term: { categoryId } },
          { term: { currency } },
          { exists: { field: 'areaPriceMinor' } },
          ...(placeId ? [{ term: { placePath: placeId } }] : []),
        ],
      },
    },
    aggs: {
      ...STATS,
      ...(placeIds.length > 0
        ? {
            places: {
              terms: { field: 'placePath', include: [...placeIds], size: placeIds.length },
              aggs: STATS,
            },
          }
        : {}),
    },
    size: 0,
    track_total_hits: true,
  };
}

interface StatAggs {
  readonly price?: { readonly values: Readonly<Record<string, number | null>> };
  readonly sellers?: { readonly value: number };
}

/** Az ilanlı ya da az satıcılı yerin fiyatı söylenmez: tek satıcı ortancayı belirleyemez. */
function statOf(aggs: StatAggs, count: number, limits: IndexLimits): AreaStat | null {
  if (count < limits.minSample || (aggs.sellers?.value ?? 0) < limits.minSellers) return null;
  const at = (percent: number) => {
    const value = aggs.price?.values[percent.toFixed(1)];
    return typeof value === 'number' && value > 0 ? Math.round(value) : null;
  };
  const [lowMinor, medianMinor, highMinor] = PERCENTS.map(at);
  return medianMinor && lowMinor && highMinor ? { medianMinor, lowMinor, highMinor, count } : null;
}

export interface IndexStats {
  readonly total: AreaStat | null;
  readonly places: ReadonlyMap<string, AreaStat>;
}

export function readIndexStats(
  response: Pick<estypes.SearchResponse<unknown>, 'hits' | 'aggregations'>,
  limits: IndexLimits,
): IndexStats {
  const hits = response.hits.total;
  const aggs = (response.aggregations ?? {}) as unknown as StatAggs & {
    readonly places?: {
      readonly buckets: readonly (StatAggs & {
        readonly key: string;
        readonly doc_count: number;
      })[];
    };
  };
  return {
    total: statOf(aggs, typeof hits === 'number' ? hits : (hits?.value ?? 0), limits),
    places: new Map(
      (aggs.places?.buckets ?? []).flatMap((bucket) => {
        const stat = statOf(bucket, bucket.doc_count, limits);
        return stat ? [[bucket.key, stat] as const] : [];
      }),
    ),
  };
}
