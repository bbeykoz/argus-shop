'use client';

import { SERVER_EVENTS, type NotificationEvent, type NotificationReadEvent } from '@argus/types';
import { useEffect, useRef } from 'react';
import { acquireSocket, releaseSocket } from '../realtime/shared-socket';

export interface NotificationHandlers {
  readonly onNew: (event: NotificationEvent) => void;
  readonly onRead: (event: NotificationReadEvent) => void;
}

/** Bildirim olayları (Faz 4e): sekmenin paylaşılan soketinden; bağlantı yoksa sessiz. */
export function useNotificationEvents(handlers: NotificationHandlers): void {
  const handlersRef = useRef(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  });

  useEffect(() => {
    let stopped = false;
    let socket: Awaited<ReturnType<typeof acquireSocket>> = null;
    const onNew = (event: NotificationEvent) => handlersRef.current.onNew(event);
    const onRead = (event: NotificationReadEvent) => handlersRef.current.onRead(event);
    void acquireSocket().then((shared) => {
      if (stopped || !shared) return;
      socket = shared;
      shared.on(SERVER_EVENTS.notification, onNew);
      shared.on(SERVER_EVENTS.notificationRead, onRead);
    });
    return () => {
      stopped = true;
      socket?.off(SERVER_EVENTS.notification, onNew);
      socket?.off(SERVER_EVENTS.notificationRead, onRead);
      releaseSocket();
    };
  }, []);
}
