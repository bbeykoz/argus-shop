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
import { io, type Socket } from 'socket.io-client';
import type { MessageView } from '../../lib/messaging';
import { realtimeTicketAction } from '../../server/actions/realtime';

export type RealtimeStatus = 'connecting' | 'live' | 'off';

export interface RealtimeHandlers {
  readonly onMessage: (message: MessageView) => void;
  readonly onRead: (event: ReadEvent) => void;
  readonly onTyping: () => void;
  readonly onPresence: (state: PresenceState) => void;
  /** Yeniden bağlanınca çağrılır: kopukluk sırasında kaçan iletiler REST'ten alınır. */
  readonly onReconnect: () => void;
}

/**
 * Sohbetin gerçek zamanlı kanalı (ADR-0026). Her bağlanma ve yeniden bağlanma BFF'den yeni
 * bilet alır; erişim tokenı tarayıcıya gelmez. Bağlantı kurulamazsa sayfa yine çalışır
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

    void (async () => {
      const first = await realtimeTicketAction();
      if (stopped) return;
      if (!first) {
        setStatus('off');
        return;
      }
      let pending: string | null = first.ticket;
      socket = io(first.url, {
        path: first.path,
        transports: ['websocket'],
        reconnectionAttempts: 10,
        auth: (callback) => {
          const ticket = pending;
          pending = null;
          if (ticket) {
            callback({ ticket });
            return;
          }
          void realtimeTicketAction().then((next) => callback({ ticket: next?.ticket ?? '' }));
        },
      });
      socketRef.current = socket;
      let connectedBefore = false;
      socket.on('connect', () => {
        setStatus('live');
        watch(socket!);
        if (connectedBefore) handlersRef.current.onReconnect();
        connectedBefore = true;
      });
      socket.on('disconnect', () => setStatus('connecting'));
      socket.io.on('reconnect_failed', () => setStatus('off'));
      socket.on(
        SERVER_EVENTS.message,
        (event: { conversationId: string; message: MessageView }) => {
          if (event.conversationId === conversationId) handlersRef.current.onMessage(event.message);
        },
      );
      socket.on(SERVER_EVENTS.read, (event: ReadEvent) => {
        if (event.conversationId === conversationId) handlersRef.current.onRead(event);
      });
      socket.on(SERVER_EVENTS.typing, (event: TypingEvent) => {
        if (event.conversationId === conversationId) handlersRef.current.onTyping();
      });
      socket.on(SERVER_EVENTS.presence, (event: PresenceEvent) => {
        if (event.userId === counterpartId) {
          handlersRef.current.onPresence({ online: event.online, lastSeenAt: event.lastSeenAt });
        }
      });
    })();

    return () => {
      stopped = true;
      socket?.disconnect();
      socketRef.current = null;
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
