import { Injectable } from '@nestjs/common';
import type { Server } from 'socket.io';

/** Kullanıcının bütün bağlantıları (sekmeler, cihazlar). */
export const userRoom = (publicId: string) => `u:${publicId}`;
/** Bir oturumun bağlantıları: oturum iptal edilince kopar. */
export const sessionRoom = (sessionId: string) => `s:${sessionId}`;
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

  toUser(publicId: string, event: string, payload: unknown): void {
    this.io?.to(userRoom(publicId)).emit(event, payload);
  }

  toRoom(room: string, event: string, payload: unknown): void {
    this.io?.to(room).emit(event, payload);
  }

  /** İptal edilen oturumların bağlantılarını keser (çıkış, tüm cihazlardan çıkış). */
  disconnectSessions(sessionIds: readonly string[]): void {
    if (!this.io || sessionIds.length === 0) return;
    this.io.in(sessionIds.map(sessionRoom)).disconnectSockets(true);
  }

  /** Kullanıcının bütün API örneklerindeki bağlantı sayısı. */
  async connections(publicId: string): Promise<number> {
    if (!this.io) return 0;
    return (await this.io.in(userRoom(publicId)).fetchSockets()).length;
  }
}
