import { Injectable } from '@nestjs/common';
import type { Server } from 'socket.io';

/** Kullanıcının bütün bağlantıları (sekmeler, cihazlar). */
export const userRoom = (publicId: string) => `u:${publicId}`;
/** Bir oturumun bağlantıları: oturum iptal edilince kopar. */
export const sessionRoom = (sessionId: string) => `s:${sessionId}`;
/**
 * Mağaza adına bağlanan çalışanlar (ADR-0058): yalnızca satıcı tarafı sohbet olaylarını alır;
 * sahibin bildirimleri ve sipariş sohbeti bu odaya gitmez.
 */
export const delegateRoom = (ownerPublicId: string) => `d:${ownerPublicId}`;
/** Bir çalışanın o mağaza adına bağlantıları: çalışan çıkarılınca kopar. */
export const memberRoom = (ownerPublicId: string, actorId: string) =>
  `d:${ownerPublicId}:${actorId}`;
/** Kullanıcının çevrimiçi durumunu izleyenler. */
export const presenceRoom = (publicId: string) => `p:${publicId}`;

/**
 * Gerçek zamanlı olay yayını (Faz 4c, ADR-0026). Socket.IO sunucusu HTTP sunucusu olan süreçte
 * bağlanır; Redis adaptörü olayı bütün API örneklerine dağıtır. Sunucu yoksa (CLI, iş kuyruğu,
 * birim testi) yayın sessizce atlanır: kalıcı durum veritabanındadır, istemci yeniden yükler.
 */
@Injectable()
export class RealtimePublisher {
  private io: Server | null = null;

  attach(io: Server): void {
    this.io = io;
  }

  detach(): void {
    this.io = null;
  }

  get attached(): boolean {
    return this.io !== null;
  }

  /** Kullanıcıya; `delegates` ise mağaza adına bağlı çalışanlarına da (satıcı tarafı olaylar). */
  toUser(publicId: string, event: string, payload: unknown, delegates = false): void {
    this.io
      ?.to(delegates ? [userRoom(publicId), delegateRoom(publicId)] : userRoom(publicId))
      .emit(event, payload);
  }

  toRoom(room: string, event: string, payload: unknown): void {
    this.io?.to(room).emit(event, payload);
  }

  /** İptal edilen oturumların bağlantılarını keser (çıkış, tüm cihazlardan çıkış). */
  disconnectSessions(sessionIds: readonly string[]): void {
    if (!this.io || sessionIds.length === 0) return;
    this.io.in(sessionIds.map(sessionRoom)).disconnectSockets(true);
  }

  /** Çalışanın mağaza adına bağlantılarını keser (çıkarıldı veya ayrıldı). */
  disconnectMember(ownerPublicId: string, actorId: string): void {
    this.io?.in(memberRoom(ownerPublicId, actorId)).disconnectSockets(true);
  }

  /** Kullanıcının bütün API örneklerindeki bağlantı sayısı. */
  async connections(publicId: string): Promise<number> {
    if (!this.io) return 0;
    return (await this.io.in(userRoom(publicId)).fetchSockets()).length;
  }
}
