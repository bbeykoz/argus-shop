import { useCallback, useEffect, useRef, useState } from 'react';
import type { OrderPage, OrderRole, OrderSummary } from './api/order-types';
import { useSession } from './session';

export interface OrdersState {
  readonly items: readonly OrderSummary[];
  readonly nextCursor: string | null;
  readonly status: 'loading' | 'ready' | 'error';
  readonly message: string | null;
  readonly refreshing: boolean;
  readonly loadingMore: boolean;
}

const INITIAL: OrdersState = {
  items: [],
  nextCursor: null,
  status: 'loading',
  message: null,
  refreshing: false,
  loadingMore: false,
};

/** Alışlarım veya satışlarım: imleçle sayfalı; rol değişince ve ekrana dönünce tazelenir. */
export function useOrders(role: OrderRole, enabled: boolean) {
  const { api } = useSession();
  const [state, setState] = useState<OrdersState>(INITIAL);
  const generation = useRef(0);
  const stateRef = useRef(state);
  stateRef.current = state;

  const fetchPage = useCallback(
    async (mode: 'loading' | 'refreshing' | 'silent' | 'more') => {
      const cursor = mode === 'more' ? stateRef.current.nextCursor : null;
      if (mode === 'more' && (!cursor || stateRef.current.loadingMore)) return;
      const current = mode === 'more' ? generation.current : ++generation.current;
      setState((s) => ({
        ...(mode === 'loading' ? INITIAL : s),
        refreshing: mode === 'refreshing',
        loadingMore: mode === 'more',
      }));
      const query = new URLSearchParams({ role, ...(cursor ? { cursor } : {}) });
      const result = await api.request<OrderPage>(`/v1/orders?${query.toString()}`);
      if (current !== generation.current) return;
      setState((s) => {
        if (!result.ok) {
          return {
            ...s,
            status: s.items.length > 0 ? 'ready' : 'error',
            message: result.error.message,
            refreshing: false,
            loadingMore: false,
          };
        }
        const items =
          mode === 'more'
            ? [...s.items, ...result.data.items.filter((o) => !s.items.some((i) => i.id === o.id))]
            : result.data.items;
        return {
          items,
          nextCursor: result.data.nextCursor,
          status: 'ready',
          message: null,
          refreshing: false,
          loadingMore: false,
        };
      });
    },
    [api, role],
  );

  useEffect(() => {
    if (enabled) void fetchPage('loading');
    else setState(INITIAL);
  }, [enabled, fetchPage]);

  const refresh = useCallback(() => void fetchPage('refreshing'), [fetchPage]);
  const reload = useCallback(() => void fetchPage('silent'), [fetchPage]);
  const loadMore = useCallback(() => void fetchPage('more'), [fetchPage]);
  return { ...state, refresh, reload, loadMore };
}
