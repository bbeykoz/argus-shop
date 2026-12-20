import { cache } from 'react';
import {
  isUuid,
  type CategoryNode,
  type CategorySchema,
  type PlaceView,
  type SearchResult,
} from '../lib/listing-api';
import {
  apiQuery,
  type FilterAttribute,
  type QueryInput,
  type QueryOutput,
  type SearchState,
} from '../lib/search-url';
import { api, type ApiResult } from './api';
import { loadCategoryTree, loadPlaces } from './listings';
import { cachedPublic, PUBLIC_TTL } from './public-cache';

/** Arama sayfasında bir sayfadaki ilan sayısı. */
export const SEARCH_PAGE_SIZE = 24;

const FILTER_TYPES = new Set(['SELECT', 'MULTISELECT', 'BOOLEAN', 'NUMBER']);

/** Şemanın süzgeci olan alanları (kategori sayfası süzgeç paneli ve adres adları). */
export function filterAttributes(schema: CategorySchema | null): FilterAttribute[] {
  return (schema?.attributes ?? [])
    .filter((a) => a.filterable && FILTER_TYPES.has(a.type))
    .map((a) => ({ key: a.key, type: a.type, name: a.name, dependsOn: a.dependsOn }));
}

/**
 * Kök adresin kategori kısmı: parçalar kökten ağaçta yürünür (`vasita/otomobil`); kalan parçalar
 * (marka, model) ayrıca döner. İlk parça kök kategori değilse null.
 */
export const resolveCategoryPath = cache(
  async (
    joined: string,
  ): Promise<{ trail: readonly CategoryNode[]; rest: readonly string[] } | null> => {
    const segments = joined.split('/').filter(Boolean);
    let nodes = await loadCategoryTree();
    const trail: CategoryNode[] = [];
    let index = 0;
    for (; index < segments.length; index += 1) {
      const node = nodes.find((n) => n.slug === segments[index]);
      if (!node) break;
      trail.push(node);
      nodes = node.children;
    }
    return trail.length > 0 ? { trail, rest: segments.slice(index) } : null;
  },
);

/** Kategori kimliğinden kökten düğümler (kayıtlı aramadan kategori sayfasına). */
export async function categoryTrailById(id: string): Promise<readonly CategoryNode[]> {
  const walk = (nodes: readonly CategoryNode[]): CategoryNode[] => {
    for (const node of nodes) {
      if (node.id === id) return [node];
      const rest = walk(node.children);
      if (rest.length > 0) return [node, ...rest];
    }
    return [];
  };
  return isUuid(id) ? walk(await loadCategoryTree()) : [];
}

const searchKey = (state: SearchState) => apiQuery(state, SEARCH_PAGE_SIZE).toString();

const loadSearchByKey = cache((query: string): Promise<ApiResult<SearchResult>> =>
  api<SearchResult>(`/v1/search?${query}`, { auth: false }),
);

/** Arama (istek başına bir kez: sayfa ve üst bilgi aynı sonucu kullanır). */
export function loadSearch(state: SearchState): Promise<ApiResult<SearchResult>> {
  return loadSearchByKey(searchKey(state));
}

/** Seçili yerin il ve ilçesi; ilçe listesi seçici için. */
export async function loadPlaceFilter(placeId: string | undefined): Promise<{
  readonly provinces: readonly PlaceView[];
  readonly provinceId: string | null;
  readonly districtId: string | null;
  readonly districts: readonly PlaceView[];
}> {
  const provinces = await loadPlaces();
  if (!placeId) return { provinces, provinceId: null, districtId: null, districts: [] };
  const chain = await loadPlaceChain(placeId);
  const provinceId = chain[0]?.id ?? null;
  const districtId = chain[1]?.id ?? null;
  const districts = provinceId ? await loadPlaces(provinceId) : [];
  return { provinces, provinceId, districtId, districts };
}

const loadPlaceChain = cache(async (id: string): Promise<readonly PlaceView[]> => {
  if (!isUuid(id)) return [];
  const result = await cachedPublic<PlaceView[]>(`/v1/places/${id}/chain`, PUBLIC_TTL.places);
  return result.ok ? result.data : [];
});

/**
 * Süzgeç formundan gelen yer: ilçe seçiliyse ve seçili ilin içindeyse ilçe, değilse il. Form
 * il değiştirildiğinde eski ilçeyi de gönderir; o yok sayılır.
 */
export async function placeFromForm(query: QueryInput): Promise<string | undefined> {
  const first = (value: string | readonly string[] | undefined) =>
    typeof value === 'string' ? value : value?.[0];
  const province = first(query.place);
  const district = first(query.district);
  if (!isUuid(district)) return isUuid(province) ? province : undefined;
  const chain = await loadPlaceChain(district);
  if (!isUuid(province) || chain[0]?.id === province) return district;
  return province;
}

/** İki sorgu aynı mı (parametre sırası önemsiz; boş değerli parametre farktır). */
export function sameQuery(current: QueryInput, canonical: QueryOutput): boolean {
  const normalize = (query: QueryInput) =>
    Object.entries(query)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => `${key}=${([] as string[]).concat(value as string).join('\u0000')}`)
      .sort()
      .join('&');
  return normalize(current) === normalize(canonical);
}
