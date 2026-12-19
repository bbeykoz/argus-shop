import { SERVER_EVENTS } from '@argus/types';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { io, type Socket } from 'socket.io-client';
import type { RealtimeTicket } from './api/messaging-types';
import { env } from './env';
import { useSession } from './session';

export type RealtimeStatus = 'idle' | 'connecting' | 'live' | 'off';

type Handler = (payload: never, ...rest: never[]) => void;

export interface Realtime {
  readonly status: RealtimeStatus;
  /** Okunmamış iletisi olan sohbet sayısı (Mesajlar sekmesinin rozeti). */
  readonly unread: number;
  /** Okunmamış bildirim sayısı (zil rozeti ve uygulama simgesi, ADR-0074). */
  readonly notifications: number;
  /** İki sayacı API'den tazeler. */
  refreshUnread(): void;
  /** Sunucu olayını dinler; dinlemeyi bırakan işlev döner. */
  on<T>(event: string, handler: (payload: T) => void): () => void;
  /** Bağlantı kurulunca ve her yeniden bağlanmada çağrılır (`reconnect` ilkinde false). */
  onConnect(handler: (reconnect: boolean) => void): () => void;
  /** Bağlıysa olayı gönderir; bağlı değilse false. */
  emit(event: string, payload: unknown, ack?: (response: never) => void): boolean;
}

const OFF: Realtime = {
  status: 'off',
  unread: 0,
  notifications: 0,
  refreshUnread: () => undefined,
  on: () => () => undefined,
  onConnect: () => () => undefined,
  emit: () => false,
};

const RealtimeContext = createContext<Realtime | null>(null);

/**
 * Uygulama başına tek gerçek zamanlı bağlantı (ADR-0026, ADR-0073). Oturum açıkken ve uygulama
 * önplandayken açık durur; arka plana geçince kapanır (bildirimleri push taşır). Her bağlanma
 * API'den yeni, tek kullanımlık bilet alır. Bağlanılamazsa ekranlar REST ile çalışır (`off`).
 */
export function RealtimeProvider({ children }: { readonly children: ReactNode }) {
  const { status: sessionStatus, api } = useSession();
  const signedIn = sessionStatus === 'signedIn';
  const [active, setActive] = useState(AppState.currentState !== 'background');
  const [status, setStatus] = useState<RealtimeStatus>('idle');
  const [unread, setUnread] = useState(0);
  const [notifications, setNotifications] = useState(0);
  const socketRef = useRef<Socket | null>(null);
  const handlers = useRef(new Map<string, Set<Handler>>());
  const connectHandlers = useRef(new Set<(reconnect: boolean) => void>());

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state: AppStateStatus) =>
      setActive(state === 'active'),
    );
    return () => subscription.remove();
  }, []);

  const refreshUnread = useCallback(() => {
    if (!signedIn) return;
    void api.request<{ conversations: number }>('/v1/conversations/unread').then((result) => {
      if (result.ok) setUnread(result.data.conversations);
    });
    void api.request<{ notifications: number }>('/v1/notifications/unread').then((result) => {
      if (result.ok) setNotifications(result.data.notifications);
    });
  }, [api, signedIn]);

  useEffect(() => {
    if (!signedIn) {
      setUnread(0);
      setNotifications(0);
      return;
    }
    if (active) refreshUnread();
  }, [signedIn, active, refreshUnread]);

  useEffect(() => {
    if (!signedIn || !active) {
      setStatus('idle');
      return;
    }
    let stopped = false;
    const ticket = () => api.request<RealtimeTicket>('/v1/realtime/tickets', { method: 'POST' });

    setStatus('connecting');
    void ticket().then((first) => {
      if (stopped) return;
      if (!first.ok) {
        setStatus('off');
        return;
      }
      let pending: string | null = first.data.ticket;
      let connectedBefore = false;
      const socket = io(env.apiUrl, {
        path: first.data.path,
        transports: ['websocket'],
        reconnectionAttempts: 10,
        auth: (callback) => {
          const value = pending;
          pending = null;
          if (value) {
            callback({ ticket: value });
            return;
          }
          void ticket().then((next) => callback({ ticket: next.ok ? next.data.ticket : '' }));
        },
      });
      socketRef.current = socket;
      socket.on('connect', () => {
        setStatus('live');
        for (const handler of connectHandlers.current) handler(connectedBefore);
        connectedBefore = true;
      });
      socket.on('disconnect', () => setStatus('connecting'));
      socket.io.on('reconnect_failed', () => setStatus('off'));
      socket.onAny((event: string, ...args: unknown[]) => {
        for (const handler of handlers.current.get(event) ?? []) {
          (handler as (...values: unknown[]) => void)(...args);
        }
      });
    });
    return () => {
      stopped = true;
      socketRef.current?.disconnect();
      socketRef.current = null;
    };
  }, [api, signedIn, active]);

  // Yeni ileti gelince rozet tazelenir (sohbet ekranı açıksa okundu bilgisi de tazeler).
  // Bildirim olayları okunmamış sayısını taşır.
  useEffect(() => {
    const listen = (event: string, handler: Handler) => {
      const set = handlers.current.get(event) ?? new Set();
      set.add(handler);
      handlers.current.set(event, set);
      return () => {
        set.delete(handler);
      };
    };
    const count = ((event: { unread?: unknown }) => {
      if (typeof event?.unread === 'number') setNotifications(event.unread);
    }) as Handler;
    const stops = [
      listen(SERVER_EVENTS.message, (() => refreshUnread()) as Handler),
      listen(SERVER_EVENTS.notification, count),
      listen(SERVER_EVENTS.notificationRead, count),
    ];
    return () => stops.forEach((stop) => stop());
  }, [refreshUnread]);

  const value = useMemo<Realtime>(
    () => ({
      status,
      unread,
      notifications,
      refreshUnread,
      on: (event, handler) => {
        const set = handlers.current.get(event) ?? new Set();
        set.add(handler as Handler);
        handlers.current.set(event, set);
        return () => {
          set.delete(handler as Handler);
        };
      },
      onConnect: (handler) => {
        connectHandlers.current.add(handler);
        return () => {
          connectHandlers.current.delete(handler);
        };
      },
      emit: (event, payload, ack) => {
        const socket = socketRef.current;
        if (!socket?.connected) return false;
        if (ack) socket.emit(event, payload, ack);
        else socket.emit(event, payload);
        return true;
      },
    }),
    [status, unread, notifications, refreshUnread],
  );

  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}

/** Sağlayıcı yoksa (testler, oturumsuz önizleme) kanal kapalı sayılır. */
export function useRealtime(): Realtime {
  return useContext(RealtimeContext) ?? OFF;
}
