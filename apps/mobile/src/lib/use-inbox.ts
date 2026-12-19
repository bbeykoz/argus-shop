import { SERVER_EVENTS } from '@argus/types';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ConversationSummary, InboxPage } from './api/messaging-types';
import { useRealtime } from './realtime';
import { useSession } from './session';

export interface InboxState {
  readonly items: readonly ConversationSummary[];
  readonly nextCursor: string | null;
  readonly status: 'loading' | 'ready' | 'error';
  readonly message: string | null;
  readonly refreshing: boolean;
  readonly loadingMore: boolean;
}

const INITIAL: InboxState = {
  items: [],
  nextCursor: null,
  status: 'loading',
  message: null,
  refreshing: false,
  loadingMore: false,
};

/**
 * Gelen kutusu: son iletiye göre sıralı sohbetler, imleçle sayfalı. Yeni ileti gelince ilk
 * sayfa sessizce tazelenir (sıra ve okunmamış sayısı değişir). Eski yanıt yok sayılır.
 */
export function useInbox(enabled: boolean) {
  const { api } = useSession();
  const realtime = useRealtime();
  const [state, setState] = useState<InboxState>(INITIAL);
  const generation = useRef(0);
  const stateRef = useRef(state);
  stateRef.current = state;

  const fetchPage = useCallback(
    async (mode: 'loading' | 'refreshing' | 'silent' | 'more') => {
      const cursor = mode === 'more' ? stateRef.current.nextCursor : null;
      if (mode === 'more' && (!cursor || stateRef.current.loadingMore)) return;
      const current = mode === 'more' ? generation.current : ++generation.current;
      setState((s) => ({
        ...s,
        ...(mode === 'loading' ? { status: 'loading' as const } : {}),
        refreshing: mode === 'refreshing',
        loadingMore: mode === 'more',
      }));
      const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
      const result = await api.request<InboxPage>(`/v1/conversations${query}`);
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
            ? [
                ...s.items,
                ...result.data.items.filter((item) => !s.items.some((i) => i.id === item.id)),
              ]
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
    [api],
  );

  useEffect(() => {
    if (enabled) void fetchPage('loading');
    else setState(INITIAL);
  }, [enabled, fetchPage]);

  useEffect(() => {
    if (!enabled) return;
    return realtime.on(SERVER_EVENTS.message, () => void fetchPage('silent'));
  }, [enabled, realtime, fetchPage]);

  // Kimlikleri sabit: odak etkisi (`useFocusEffect`) her çizimde yeniden çalışmasın.
  const refresh = useCallback(() => void fetchPage('refreshing'), [fetchPage]);
  /** Ekrana dönünce (sohbetten geri) okunmamış sayıları tazelenir. */
  const reload = useCallback(() => void fetchPage('silent'), [fetchPage]);
  const loadMore = useCallback(() => void fetchPage('more'), [fetchPage]);
  return { ...state, refresh, reload, loadMore };
}
