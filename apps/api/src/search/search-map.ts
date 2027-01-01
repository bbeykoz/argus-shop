import type { estypes } from '@elastic/elasticsearch';
import { decodeArea, placesInArea } from '@argus/config';
import type { Currency, Locale } from '@argus/types';
import type { PlaceRow } from '../places/places.service.js';
import { matchingAll, type CardSource, type QueryPlan } from './search-query.js';

/** Haritadaki birim: ilçe / община. İlanın kesin yeri saklanmaz ve gösterilmez (KVKK/GDPR). */
const DISTRICT_LEVEL = 2;

export interface MapCount {
  readonly id: string;
  readonly count: number;
  readonly minPrice: number | null;
}

/** Haritada gösterilebilen ilçeler: merkezi bilinenler. */
export const mapDistricts = (rows: readonly PlaceRow[]): PlaceRow[] =>
  rows.filter((row) => row.level === DISTRICT_LEVEL && row.lat !== null && row.lng !== null);

/** Çizilen alandaki ilçeler: ilanın kesin yeri saklanmadığı için ilçenin merkezine bakılır. */
export function drawnDistricts(rows: readonly PlaceRow[], drawn: string): string[] {
  const area = decodeArea(drawn);
  if (!area) return [];
  const districts = mapDistricts(rows).map((row) => ({ id: row.id, lat: row.lat!, lng: row.lng! }));
  return placesInArea(districts, area).map((district) => district.id);
}

/** Aramaya uyan ilanların ilçe başına sayısı ve en düşük fiyatı; ilanın kendisi istenmez. */
export function buildMapQuery(
  plan: QueryPlan,
  districtIds: readonly string[],
): Omit<estypes.SearchRequest, 'index'> {
  return {
    query: matchingAll(plan),
    aggs: {
      places: {
        terms: {
          field: 'placePath',
          include: [...districtIds],
          size: Math.max(1, districtIds.length),
        },
        aggs: { minPrice: { min: { field: 'priceMinor' } } },
      },
    },
    size: 0,
    // Sayılar toplamı tutsun: burada "10 000+" yok.
    track_total_hits: true,
  };
}

export function readMapCounts(response: estypes.SearchResponse<CardSource>): {
  readonly total: number;
  /** Yalnızca ili yazılmış ya da ilçesinin merkezi bilinmeyen ilanlar. */
  readonly unplaced: number;
  readonly places: readonly MapCount[];
} {
  const hits = response.hits.total;
  const total = typeof hits === 'number' ? hits : (hits?.value ?? 0);
  const { buckets } = (response.aggregations?.places ?? { buckets: [] }) as {
    buckets: { key: string; doc_count: number; minPrice?: { value: number | null } }[];
  };
  const places = buckets.map((bucket) => ({
    id: bucket.key,
    count: bucket.doc_count,
    minPrice: bucket.minPrice?.value ?? null,
  }));
  return {
    total,
    unplaced: Math.max(0, total - places.reduce((sum, place) => sum + place.count, 0)),
    places,
  };
}

/** Sayıların haritadaki hâli; çok ilanlı ilçe önce. */
export function mapPlaces(
  rows: readonly PlaceRow[],
  counts: readonly MapCount[],
  currency: Currency,
  locale: Locale,
) {
  const byId = new Map(rows.map((row) => [row.id, row]));
  // Bulgarca arayüzde Kiril ad, diğer dillerde Latin yazım (`PlacesService` ile aynı).
  const nameOf = (row: PlaceRow | undefined) =>
    row ? (locale === 'bg' ? row.name : row.nameLatin) : null;
  return counts
    .flatMap(({ id, count, minPrice }) => {
      const row = byId.get(id);
      if (!row || row.lat === null || row.lng === null) return [];
      return [
        {
          id,
          name: nameOf(row)!,
          province: nameOf(row.parentId ? byId.get(row.parentId) : undefined),
          lat: row.lat,
          lng: row.lng,
          count,
          minPrice: minPrice === null ? null : { amountMinor: minPrice, currency },
        },
      ];
    })
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, locale));
}
