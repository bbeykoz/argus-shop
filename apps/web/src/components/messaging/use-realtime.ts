'use client';

import {
  CLIENT_EVENTS,
  SERVER_EVENTS,
  type PresenceEvent,
  type PresenceState,
  type ReadEvent,
  type TypingEvent,
  type WatchAck,
} from '@argus/types';
import { useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import type { MessageView } from '../../lib/messaging';
import { acquireSocket, releaseSocket } from '../realtime/shared-socket';

export type RealtimeStatus = 'connecting' | 'live' | 'off';

export interface RealtimeHandlers {
  readonly onMessage: (message: MessageView) => void;
  readonly onRead: (event: ReadEvent) => void;
  readonly onTyping: () => void;
  readonly onPresence: (state: PresenceState) => void;
  /**
   * Her bağlanışta (ilki dahil) ve soket zaten bağlıysa dinleme başlarken çağrılır: sunucu
   * çizimiyle dinleme arasında veya kopukluk sırasında kaçan iletiler REST'ten alınır.
   */
  readonly onSync: () => void;
}

/**
 * Sohbetin gerçek zamanlı kanalı (ADR-0026). Sekmenin paylaşılan soketini kullanır; erişim
 * tokenı tarayıcıya gelmez. Bağlantı kurulamazsa sayfa yine çalışır
 * (`off`): iletiler REST'ten gider, yenilemeyle gelir.
 */
export function useRealtime(
  conversationId: string,
  counterpartId: string,
  handlers: RealtimeHandlers,
): { readonly status: RealtimeStatus; readonly typing: () => void } {
  const [status, setStatus] = useState<RealtimeStatus>('connecting');
  const socketRef = useRef<Socket | null>(null);
  const handlersRef = useRef(handlers);
  const lastTyping = useRef(0);

  useEffect(() => {
    handlersRef.current = handlers;
  });

  useEffect(() => {
    let stopped = false;
    let socket: Socket | null = null;
    const watch = (target: Socket) => {
      target.emit(CLIENT_EVENTS.watch, { conversationId }, (ack: WatchAck) => {
        if (ack.ok)
          handlersRef.current.onPresence({ online: ack.online, lastSeenAt: ack.lastSeenAt });
      });
    };
    const onConnect = () => {
      setStatus('live');
      if (socket) watch(socket);
      handlersRef.current.onSync();
    };
    const onDisconnect = () => setStatus('connecting');
    const onFailed = () => setStatus('off');
    const onMessage = (event: { conversationId: string; message: MessageView }) => {
      if (event.conversationId === conversationId) handlersRef.current.onMessage(event.message);
    };
    const onRead = (event: ReadEvent) => {
      if (event.conversationId === conversationId) handlersRef.current.onRead(event);
    };
    const onTyping = (event: TypingEvent) => {
      if (event.conversationId === conversationId) handlersRef.current.onTyping();
    };
    const onPresence = (event: PresenceEvent) => {
      if (event.userId === counterpartId) {
        handlersRef.current.onPresence({ online: event.online, lastSeenAt: event.lastSeenAt });
      }
    };

    // Paylaşılan soket (zil ile aynı bağlantı); bırakma her durumda bir kez.
    void acquireSocket().then((shared) => {
      if (stopped) return;
      if (!shared) {
        setStatus('off');
        return;
      }
      socket = shared;
      socketRef.current = shared;
      shared.on('connect', onConnect);
      shared.on('disconnect', onDisconnect);
      shared.io.on('reconnect_failed', onFailed);
      shared.on(SERVER_EVENTS.message, onMessage);
      shared.on(SERVER_EVENTS.read, onRead);
      shared.on(SERVER_EVENTS.typing, onTyping);
      shared.on(SERVER_EVENTS.presence, onPresence);
      if (shared.connected) {
        setStatus('live');
        watch(shared);
        handlersRef.current.onSync();
      }
    });

    return () => {
      stopped = true;
      if (socket) {
        socket.emit(CLIENT_EVENTS.unwatch, { conversationId });
        socket.off('connect', onConnect);
        socket.off('disconnect', onDisconnect);
        socket.io.off('reconnect_failed', onFailed);
        socket.off(SERVER_EVENTS.message, onMessage);
        socket.off(SERVER_EVENTS.read, onRead);
        socket.off(SERVER_EVENTS.typing, onTyping);
        socket.off(SERVER_EVENTS.presence, onPresence);
      }
      socketRef.current = null;
      releaseSocket();
    };
  }, [conversationId, counterpartId]);

  const typing = () => {
    const now = Date.now();
    if (now - lastTyping.current < 2_000) return;
    lastTyping.current = now;
    socketRef.current?.emit(CLIENT_EVENTS.typing, { conversationId });
  };

  return { status, typing };
}
