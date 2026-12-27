import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import type { SearchResult } from './api/listing-types';
import {
  INITIAL_SEARCH,
  searchQuery,
  searchReducer,
  type SearchFilters,
  type SearchState,
} from './search';
import { usePreferences } from './preferences';
import { useSession } from './session';

export interface SearchControls extends SearchState {
  refresh(): void;
  loadMore(): void;
  retry(): void;
}

/**
 * Sonsuz kaydırmalı arama. Süzgeç, market veya dil değişince baştan yüklenir; eski isteğin geç
 * gelen yanıtı yok sayılır. `enabled` false iken (ör. konum beklenirken) istek gitmez.
 */
export function useSearch(filters: SearchFilters, enabled = true): SearchControls {
  const { api } = useSession();
  const { market, locale } = usePreferences();
  const [state, dispatch] = useReducer(searchReducer, INITIAL_SEARCH);
  const generation = useRef(0);
  const stateRef = useRef(state);
  stateRef.current = state;
  const key = searchQuery(filters);

  const fetchPage = useCallback(
    async (mode: 'loading' | 'refreshing' | 'loadingMore') => {
      const cursor = mode === 'loadingMore' ? stateRef.current.nextCursor : null;
      if (mode === 'loadingMore' && !cursor) return;
      const current = mode === 'loadingMore' ? generation.current : ++generation.current;
      dispatch({ type: 'start', mode });
      const result = await api.request<SearchResult>(`/v1/search?${searchQuery(filters, cursor)}`, {
        auth: false,
      });
      if (current !== generation.current) return;
      if (result.ok)
        dispatch({ type: 'page', result: result.data, append: mode === 'loadingMore' });
      else dispatch({ type: 'fail', message: result.error.message });
    },
    // `key` süzgeçlerin içeriğini temsil eder; nesne kimliği değişse de aynı arama tekrarlanmaz.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [api, key, market, locale],
  );

  useEffect(() => {
    if (enabled) void fetchPage('loading');
  }, [fetchPage, enabled]);

  const loadMore = useCallback(() => {
    const { status, nextCursor } = stateRef.current;
    if (status === 'ready' && nextCursor) void fetchPage('loadingMore');
  }, [fetchPage]);

  return {
    ...state,
    refresh: () => void fetchPage('refreshing'),
    loadMore,
    retry: () => void fetchPage(stateRef.current.items.length > 0 ? 'loadingMore' : 'loading'),
  };
}

/** Süzgeç sayfasında önizleme gecikmesi (yazarken her tuşta istek gitmesin). */
export const PREVIEW_DELAY_MS = 300;

export interface FacetPreview {
  readonly total: number;
  readonly facets: SearchResult['facets'];
}

/**
 * Süzgeç sayfası açıkken taslak süzgeçlerle sonuç sayısı ve süzgeç sayımları (tek kartlık
 * istek). Bağımlı alanların seçenekleri (ör. markaya göre modeller) buradan gelir. `attempt`
 * değişince yeniden istenir; gelmezse eski sayılar kalır.
 */
export function useFacetPreview(
  filters: SearchFilters,
  enabled: boolean,
  attempt = 0,
): FacetPreview | null {
  const { api } = useSession();
  const { market, locale } = usePreferences();
  const [preview, setPreview] = useState<FacetPreview | null>(null);
  const latest = useRef(0);
  const key = searchQuery(filters, null, 1);

  useEffect(() => {
    const id = ++latest.current;
    if (!enabled) {
      setPreview(null);
      return;
    }
    const timer = setTimeout(() => {
      void api.request<SearchResult>(`/v1/search?${key}`, { auth: false }).then((result) => {
        if (id === latest.current && result.ok) {
          setPreview({ total: result.data.total.value, facets: result.data.facets });
        }
      });
    }, PREVIEW_DELAY_MS);
    return () => clearTimeout(timer);
  }, [api, key, enabled, market, locale, attempt]);

  return preview;
}
