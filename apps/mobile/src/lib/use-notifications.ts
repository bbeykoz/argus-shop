import { formatMoney } from '@argus/i18n';
import {
  CURRENCIES,
  SERVER_EVENTS,
  type Currency,
  type Locale,
  type NotificationEvent,
  type NotificationView,
} from '@argus/types';
import type { TFunction } from 'i18next';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRealtime } from './realtime';
import { useSession } from './session';

interface NotificationPage {
  readonly items: readonly NotificationView[];
  readonly nextBefore: string | null;
  readonly unread: number;
}

export interface NotificationsState {
  readonly items: readonly NotificationView[];
  readonly nextBefore: string | null;
  readonly status: 'loading' | 'ready' | 'error';
  readonly message: string | null;
  readonly refreshing: boolean;
  readonly loadingMore: boolean;
}

const INITIAL: NotificationsState = {
  items: [],
  nextBefore: null,
  status: 'loading',
  message: null,
  refreshing: false,
  loadingMore: false,
};

/**
 * Bildirim metni istemcide üretilir (`notifications.types.<tür>`, web ile aynı anahtarlar); teklif ve
 * sipariş tutarı dilde biçimlenip `amount` değeri olur.
 */
export function notificationText(
  t: TFunction,
  item: NotificationView,
  locale: Locale,
): { readonly title: string; readonly body: string } {
  const currency = item.amount?.currency;
  const amount =
    item.amount && CURRENCIES.includes(currency as Currency)
      ? formatMoney(
          { amountMinor: item.amount.amountMinor, currency: currency as Currency },
          locale,
        )
      : undefined;
  const values = { ...item.values, ...(amount ? { amount } : {}) };
  return {
    title: t(`notifications:types.${item.type}.title`),
    body: t(`notifications:types.${item.type}.body`, values),
  };
}

/** Yeni bildirimler başa; aynı kimlik bir kez (canlı olay ve sayfa çakışabilir). */
export function mergeNotifications(
  current: readonly NotificationView[],
  incoming: readonly NotificationView[],
): NotificationView[] {
  const byId = new Map(current.map((item) => [item.id, item]));
  for (const item of incoming) byId.set(item.id, item);
  return [...byId.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * Bildirim listesi (ADR-0074): `before` imleciyle sayfalı; yeni bildirim canlı eklenir. Okundu
 * işareti iyimser; sayaç (`useRealtime().notifications`) API'den tazelenir.
 */
export function useNotifications() {
  const { api } = useSession();
  const realtime = useRealtime();
  const [state, setState] = useState<NotificationsState>(INITIAL);
  const generation = useRef(0);
  const stateRef = useRef(state);
  stateRef.current = state;
  const { refreshUnread } = realtime;

  const fetchPage = useCallback(
    async (mode: 'loading' | 'refreshing' | 'more') => {
      const before = mode === 'more' ? stateRef.current.nextBefore : null;
      if (mode === 'more' && (!before || stateRef.current.loadingMore)) return;
      const current = mode === 'more' ? generation.current : ++generation.current;
      setState((s) => ({
        ...s,
        ...(mode === 'loading' ? { status: 'loading' as const } : {}),
        refreshing: mode === 'refreshing',
        loadingMore: mode === 'more',
      }));
      const query = before ? `?before=${encodeURIComponent(before)}` : '';
      const result = await api.request<NotificationPage>(`/v1/notifications${query}`);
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
        return {
          items:
            mode === 'more' ? mergeNotifications(s.items, result.data.items) : result.data.items,
          nextBefore: result.data.nextBefore,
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
    void fetchPage('loading');
  }, [fetchPage]);

  useEffect(
    () =>
      realtime.on<NotificationEvent>(SERVER_EVENTS.notification, (event) =>
        setState((s) => ({ ...s, items: mergeNotifications(s.items, [event.notification]) })),
      ),
    [realtime],
  );

  const markRead = useCallback(
    (item: NotificationView) => {
      if (item.readAt) return;
      const now = new Date().toISOString();
      setState((s) => ({
        ...s,
        items: s.items.map((n) => (n.id === item.id ? { ...n, readAt: now } : n)),
      }));
      void api
        .request<null>(`/v1/notifications/${encodeURIComponent(item.id)}/read`, { method: 'POST' })
        .then(() => refreshUnread());
    },
    [api, refreshUnread],
  );

  const markAllRead = useCallback(async () => {
    const result = await api.request<null>('/v1/notifications/read-all', { method: 'POST' });
    if (!result.ok) {
      setState((s) => ({ ...s, message: result.error.message }));
      return;
    }
    const now = new Date().toISOString();
    setState((s) => ({
      ...s,
      message: null,
      items: s.items.map((n) => (n.readAt ? n : { ...n, readAt: now })),
    }));
    refreshUnread();
  }, [api, refreshUnread]);

  const refresh = useCallback(() => void fetchPage('refreshing'), [fetchPage]);
  const loadMore = useCallback(() => void fetchPage('more'), [fetchPage]);
  return { ...state, refresh, loadMore, markRead, markAllRead };
}
