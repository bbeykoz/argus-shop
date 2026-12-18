import type { ListingCard, SearchResult } from './api/listing-types';

/** Mobilde sunulan sıralamalar (`nearest` yakındakiler adımında, 9c-2). */
export const SORTS = ['recommended', 'newest', 'priceAsc', 'priceDesc'] as const;
export type Sort = (typeof SORTS)[number];

export const PAGE_SIZE = 24;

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
  return {
    ...(q ? { q: q.slice(0, 200) } : {}),
    ...(categoryId && /^[0-9a-f-]{36}$/.test(categoryId)
      ? { category: { id: categoryId, name: categoryName ?? '' } }
      : {}),
    ...(priceMin !== undefined ? { priceMin } : {}),
    ...(priceMax !== undefined ? { priceMax } : {}),
    ...(single(params.safePay) === 'true' ? { safePay: true } : {}),
    ...(single(params.photos) === 'true' ? { photos: true } : {}),
    ...(single(params.business) === 'true' ? { business: true } : {}),
    ...(isSort(sort) ? { sort } : {}),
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
  return params;
}

/** `GET /v1/search` sorgu dizesi. */
export function searchQuery(filters: SearchFilters, cursor?: string | null): string {
  const query = new URLSearchParams();
  if (filters.q) query.set('q', filters.q);
  if (filters.category) query.set('category', filters.category.id);
  if (filters.priceMin !== undefined) query.set('priceMin', String(filters.priceMin));
  if (filters.priceMax !== undefined) query.set('priceMax', String(filters.priceMax));
  if (filters.safePay) query.set('safePay', 'true');
  if (filters.photos) query.set('photos', 'true');
  if (filters.business) query.set('business', 'true');
  if (filters.sort && filters.sort !== 'recommended') query.set('sort', filters.sort);
  query.set('size', String(PAGE_SIZE));
  if (cursor) query.set('cursor', cursor);
  return query.toString();
}

/** Süzgeç düğmesindeki sayı: kelime, kategori ve sıralama hariç etkin süzgeçler. */
export function activeFilterCount(filters: SearchFilters): number {
  return [
    filters.priceMin !== undefined || filters.priceMax !== undefined,
    filters.safePay,
    filters.photos,
    filters.business,
  ].filter(Boolean).length;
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
