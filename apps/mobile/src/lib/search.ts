import type { FacetView, ListingCard, SearchResult } from './api/listing-types';

/** Sıralamalar. `nearest` yalnızca konum (cihaz konumu veya il/ilçe) seçiliyken sunulur. */
export const SORTS = [
  'recommended',
  'newest',
  'popular',
  'priceAsc',
  'priceDesc',
  'nearest',
] as const;
export type Sort = (typeof SORTS)[number];

export const PAGE_SIZE = 24;

/** Yakındakiler yarıçapları (km); API 1–500 km kabul eder. */
export const RADII = [5, 10, 25, 50, 100] as const;
export const DEFAULT_RADIUS = 25;

/** Kategori alanı süzgeci: seçimli alanlarda değerler, sayıda aralık, evet/hayırda tek değer. */
export interface AttributeFilter {
  readonly values?: readonly string[];
  readonly min?: number;
  readonly max?: number;
}
export type AttributeFilters = Readonly<Record<string, AttributeFilter>>;

/** Cihaz konumu, ~1 km'ye yuvarlanmış (ADR-0069). */
export interface Coordinates {
  readonly lat: number;
  readonly lng: number;
}

/** Arama süzgeçleri. Fiyatlar küçük birimde (kuruş / sent), API ile aynı. */
export interface SearchFilters {
  readonly q?: string;
  readonly category?: { readonly id: string; readonly name: string };
  readonly priceMin?: number;
  readonly priceMax?: number;
  readonly safePay?: boolean;
  readonly photos?: boolean;
  readonly business?: boolean;
  readonly sort?: Sort;
  /** Kategori alanları (`a.marka=…`); kategori değişince temizlenir. */
  readonly attributes?: AttributeFilters;
  /** Cihaz konumu ve yarıçap; il/ilçe seçimiyle birlikte kullanılmaz. */
  readonly near?: Coordinates;
  readonly radiusKm?: number;
  readonly place?: { readonly id: string; readonly name: string };
}

const ATTRIBUTE_KEY = /^[a-zA-Z][a-zA-Z0-9_]{0,49}$/;
const ATTRIBUTE_PARAM = /^a\.([a-zA-Z][a-zA-Z0-9_]{0,49})(?:\.(min|max))?$/;
const UUID = /^[0-9a-f-]{36}$/;

/** Koordinatı iki ondalığa (~1 km) yuvarlar: ilan konumu zaten ilçe merkezi. */
export function roundCoordinate(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Konum süzgeci var mı (cihaz konumu veya il/ilçe)? `nearest` sıralaması buna bağlı. */
export function hasLocation(filters: SearchFilters): boolean {
  return Boolean(filters.near ?? filters.place);
}

/** Süzgeçlere göre sunulan sıralamalar. */
export function availableSorts(filters: SearchFilters): readonly Sort[] {
  return hasLocation(filters) ? SORTS : SORTS.filter((sort) => sort !== 'nearest');
}

/** Konumu bırakır; `nearest` sıralaması da önerilene döner. */
export function withoutLocation(filters: SearchFilters): SearchFilters {
  const { near: _near, radiusKm: _radius, place: _place, sort, ...rest } = filters;
  return { ...rest, ...(sort && sort !== 'nearest' ? { sort } : {}) };
}

/** Kategori değişir; eski kategorinin alan süzgeçleri geçersizdir. */
export function withCategory(
  filters: SearchFilters,
  category: SearchFilters['category'],
): SearchFilters {
  const { category: _category, attributes: _attributes, ...rest } = filters;
  return category ? { ...rest, category } : rest;
}

/** Boş alan süzgeçlerini atar; hiçbiri kalmazsa `undefined`. */
function compact(attributes: Record<string, AttributeFilter>): AttributeFilters | undefined {
  const entries = Object.entries(attributes).filter(
    ([, f]) => (f.values?.length ?? 0) > 0 || f.min !== undefined || f.max !== undefined,
  );
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

/** Alan süzgecini değiştirir. Üst alanı boşalan bağımlı alanlar (ör. model) da temizlenir. */
export function setAttribute(
  attributes: AttributeFilters | undefined,
  key: string,
  filter: AttributeFilter,
  facets: readonly FacetView[],
): AttributeFilters | undefined {
  const next: Record<string, AttributeFilter> = { ...attributes, [key]: filter };
  if (!(filter.values?.length ?? 0)) {
    const cleared = [key];
    for (let index = 0; index < cleared.length; index++) {
      for (const facet of facets) {
        if (facet.dependsOn === cleared[index] && facet.key in next) {
          delete next[facet.key];
          cleared.push(facet.key);
        }
      }
    }
  }
  return compact(next);
}

/** Seçimli alanda değeri ekler veya çıkarır. */
export function toggleValue(
  attributes: AttributeFilters | undefined,
  key: string,
  value: string,
  facets: readonly FacetView[],
): AttributeFilters | undefined {
  const current = attributes?.[key]?.values ?? [];
  const values = current.includes(value)
    ? current.filter((v) => v !== value)
    : [...current, value].slice(0, 50);
  return setAttribute(attributes, key, { values }, facets);
}

/** Gösterilecek alanlar: bağımlı alan üst alanında seçim varken görünür. */
export function visibleFacets(
  facets: readonly FacetView[],
  attributes: AttributeFilters | undefined,
): FacetView[] {
  return facets.filter(
    (facet) =>
      (facet.type === 'NUMBER' && 'min' in facet) ||
      ('buckets' in facet &&
        (facet.buckets.length > 0 || (attributes?.[facet.key]?.values?.length ?? 0) > 0) &&
        (!facet.dependsOn || (attributes?.[facet.dependsOn]?.values?.length ?? 0) > 0)),
  );
}

function decimal(value: string | undefined): number | undefined {
  if (!value || !/^-?\d{1,15}(\.\d{1,6})?$/.test(value)) return undefined;
  return Number(value);
}

function attributesFromParams(params: RouteParams): AttributeFilters | undefined {
  const attributes: Record<string, AttributeFilter> = {};
  for (const [name, raw] of Object.entries(params)) {
    const match = ATTRIBUTE_PARAM.exec(name);
    const value = single(raw);
    if (!match || value === undefined) continue;
    const key = match[1]!;
    const bound = match[2] as 'min' | 'max' | undefined;
    const current = attributes[key] ?? {};
    if (bound) {
      const number = decimal(value);
      if (number !== undefined) attributes[key] = { ...current, [bound]: number };
    } else {
      const values = value
        .split(',')
        .map((v) => v.trim())
        .filter((v) => v && v.length <= 100)
        .slice(0, 50);
      attributes[key] = { ...current, values };
    }
  }
  return compact(attributes);
}

function nearFromParam(value: string | undefined): Coordinates | undefined {
  const match = /^(-?\d{1,2}(?:\.\d{1,6})?),(-?\d{1,3}(?:\.\d{1,6})?)$/.exec(value ?? '');
  if (!match) return undefined;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return undefined;
  return { lat: roundCoordinate(lat), lng: roundCoordinate(lng) };
}

const nearParam = (near: Coordinates) =>
  `${roundCoordinate(near.lat)},${roundCoordinate(near.lng)}`;

/** Alan süzgeçlerinin sorgu adları (`a.marka`, `a.km.min`). */
function attributeEntries(attributes: AttributeFilters | undefined): [string, string][] {
  const entries: [string, string][] = [];
  for (const [key, filter] of Object.entries(attributes ?? {})) {
    if (!ATTRIBUTE_KEY.test(key)) continue;
    if (filter.values?.length) entries.push([`a.${key}`, filter.values.join(',')]);
    if (filter.min !== undefined) entries.push([`a.${key}.min`, String(filter.min)]);
    if (filter.max !== undefined) entries.push([`a.${key}.max`, String(filter.max)]);
  }
  return entries;
}

type RouteParams = Readonly<Record<string, string | string[] | undefined>>;

function single(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function amount(value: string | undefined): number | undefined {
  if (!value || !/^\d{1,15}$/.test(value)) return undefined;
  return Number(value);
}

const isSort = (value: string | undefined): value is Sort =>
  (SORTS as readonly string[]).includes(value ?? '');

/** Rota parametrelerinden süzgeçler (`/search?q=…&category=…`); geçersiz değerler yok sayılır. */
export function filtersFromParams(params: RouteParams): SearchFilters {
  const q = single(params.q)?.trim();
  const categoryId = single(params.category);
  const categoryName = single(params.categoryName);
  const sort = single(params.sort);
  const priceMin = amount(single(params.priceMin));
  const priceMax = amount(single(params.priceMax));
  const attributes = categoryId ? attributesFromParams(params) : undefined;
  const near = nearFromParam(single(params.near));
  const radius = Number(single(params.radiusKm));
  const placeId = single(params.place);
  const place = !near && placeId && UUID.test(placeId) ? placeId : undefined;
  return {
    ...(q ? { q: q.slice(0, 200) } : {}),
    ...(categoryId && UUID.test(categoryId)
      ? { category: { id: categoryId, name: categoryName ?? '' } }
      : {}),
    ...(attributes && categoryId && UUID.test(categoryId) ? { attributes } : {}),
    ...(near ? { near } : {}),
    ...(near && (RADII as readonly number[]).includes(radius) ? { radiusKm: radius } : {}),
    ...(place ? { place: { id: place, name: single(params.placeName) ?? '' } } : {}),
    ...(priceMin !== undefined ? { priceMin } : {}),
    ...(priceMax !== undefined ? { priceMax } : {}),
    ...(single(params.safePay) === 'true' ? { safePay: true } : {}),
    ...(single(params.photos) === 'true' ? { photos: true } : {}),
    ...(single(params.business) === 'true' ? { business: true } : {}),
    ...(isSort(sort) && (sort !== 'nearest' || near || place) ? { sort } : {}),
  };
}

/** Süzgeçlerin rota parametreleri (ekranlar arası geçiş için). */
export function filtersToParams(filters: SearchFilters): Record<string, string> {
  const params: Record<string, string> = {};
  if (filters.q) params.q = filters.q;
  if (filters.category) {
    params.category = filters.category.id;
    params.categoryName = filters.category.name;
  }
  if (filters.priceMin !== undefined) params.priceMin = String(filters.priceMin);
  if (filters.priceMax !== undefined) params.priceMax = String(filters.priceMax);
  if (filters.safePay) params.safePay = 'true';
  if (filters.photos) params.photos = 'true';
  if (filters.business) params.business = 'true';
  if (filters.sort) params.sort = filters.sort;
  for (const [name, value] of attributeEntries(filters.attributes)) params[name] = value;
  if (filters.near) {
    params.near = nearParam(filters.near);
    if (filters.radiusKm) params.radiusKm = String(filters.radiusKm);
  } else if (filters.place) {
    params.place = filters.place.id;
    params.placeName = filters.place.name;
  }
  return params;
}

/** `GET /v1/search` sorgu dizesi. */
export function searchQuery(
  filters: SearchFilters,
  cursor?: string | null,
  size: number = PAGE_SIZE,
): string {
  const query = new URLSearchParams();
  if (filters.q) query.set('q', filters.q);
  if (filters.category) query.set('category', filters.category.id);
  if (filters.priceMin !== undefined) query.set('priceMin', String(filters.priceMin));
  if (filters.priceMax !== undefined) query.set('priceMax', String(filters.priceMax));
  if (filters.safePay) query.set('safePay', 'true');
  if (filters.photos) query.set('photos', 'true');
  if (filters.business) query.set('business', 'true');
  if (filters.category) {
    for (const [name, value] of attributeEntries(filters.attributes)) query.set(name, value);
  }
  if (filters.near) {
    query.set('near', nearParam(filters.near));
    query.set('radiusKm', String(filters.radiusKm ?? DEFAULT_RADIUS));
  } else if (filters.place) {
    query.set('place', filters.place.id);
  }
  const sort = filters.sort === 'nearest' && !hasLocation(filters) ? undefined : filters.sort;
  if (sort && sort !== 'recommended') query.set('sort', sort);
  query.set('size', String(size));
  if (cursor) query.set('cursor', cursor);
  return query.toString();
}

/** Süzgeç düğmesindeki sayı: kelime, kategori ve sıralama hariç etkin süzgeçler. */
export function activeFilterCount(filters: SearchFilters): number {
  return (
    [
      filters.priceMin !== undefined || filters.priceMax !== undefined,
      filters.safePay,
      filters.photos,
      filters.business,
      hasLocation(filters),
    ].filter(Boolean).length + Object.keys(filters.attributes ?? {}).length
  );
}

export type SearchStatus = 'loading' | 'refreshing' | 'loadingMore' | 'ready' | 'error';

export interface SearchState {
  readonly status: SearchStatus;
  readonly items: readonly ListingCard[];
  readonly promoted: readonly ListingCard[];
  readonly total: number | null;
  readonly nextCursor: string | null;
  readonly facets: SearchResult['facets'] | null;
  readonly error: string | null;
}

export const INITIAL_SEARCH: SearchState = {
  status: 'loading',
  items: [],
  promoted: [],
  total: null,
  nextCursor: null,
  facets: null,
  error: null,
};

export type SearchAction =
  | { readonly type: 'start'; readonly mode: 'loading' | 'refreshing' | 'loadingMore' }
  | { readonly type: 'page'; readonly result: SearchResult; readonly append: boolean }
  | { readonly type: 'fail'; readonly message: string };

/** Sonsuz kaydırmalı arama durumu. Sonraki sayfadaki yinelenen ilanlar atlanır. */
export function searchReducer(state: SearchState, action: SearchAction): SearchState {
  switch (action.type) {
    case 'start':
      return {
        ...(action.mode === 'loading' ? INITIAL_SEARCH : state),
        status: action.mode,
        error: null,
      };
    case 'page': {
      const { result } = action;
      if (!action.append) {
        return {
          status: 'ready',
          items: result.items,
          promoted: result.promoted ?? [],
          total: result.total.value,
          nextCursor: result.nextCursor,
          facets: result.facets,
          error: null,
        };
      }
      const seen = new Set(state.items.map((item) => item.id));
      return {
        ...state,
        status: 'ready',
        items: [...state.items, ...result.items.filter((item) => !seen.has(item.id))],
        nextCursor: result.nextCursor,
      };
    }
    case 'fail':
      return { ...state, status: 'error', error: action.message };
  }
}
