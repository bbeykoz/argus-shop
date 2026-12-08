'use client';

import { io, type Socket } from 'socket.io-client';
import { realtimeTicketAction } from '../../server/actions/realtime';

/**
 * Sekme başına tek gerçek zamanlı bağlantı (ADR-0026). Üst menüdeki zil ve sohbet ekranı aynı
 * soketi paylaşır; son kullanıcı bırakınca bağlantı kapanır. Her bağlanma ve yeniden bağlanma
 * BFF'den yeni, tek kullanımlık bilet alır. Oturum yoksa veya API erişilemezse null.
 */
let socket: Socket | null = null;
let starting: Promise<Socket | null> | null = null;
let users = 0;

async function open(): Promise<Socket | null> {
  const first = await realtimeTicketAction();
  if (!first) return null;
  let pending: string | null = first.ticket;
  const created = io(first.url, {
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
  return created;
}

/** Soketi alır (gerekirse açar). Her `acquireSocket` için bir `releaseSocket` çağrılmalı. */
export async function acquireSocket(): Promise<Socket | null> {
  users += 1;
  if (socket) return socket;
  starting ??= open().then((created) => {
    starting = null;
    // Açılırken herkes bıraktıysa bağlantı tutulmaz.
    if (created && users === 0) {
      created.disconnect();
      return null;
    }
    socket = created;
    return created;
  });
  return starting;
}

export function releaseSocket(): void {
  users = Math.max(0, users - 1);
  if (users > 0 || !socket) return;
  socket.disconnect();
  socket = null;
}
