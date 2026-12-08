import type { PresenceState } from '@argus/types';
import { SERVER_EVENTS } from '@argus/types';
import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { RedisService } from '../infra/redis.service.js';
import { presenceRoom, RealtimePublisher } from './realtime.publisher.js';

/** Çevrimiçi anahtarının ömrü; bağlı kullanıcılar için `REFRESH_MS`'de bir yenilenir. */
const ONLINE_TTL_SECONDS = 90;
const REFRESH_MS = 30_000;
/** Son görülme bilgisi en çok bu kadar tutulur (veri minimizasyonu). */
const LAST_SEEN_TTL_SECONDS = 30 * 24 * 3600;
const onlineKey = (publicId: string) => `rt:online:${publicId}`;
const seenKey = (publicId: string) => `rt:seen:${publicId}`;

/**
 * Çevrimiçi durumu (ADR-0026). Her API örneği kendi bağlantılarını sayar ve Redis'teki süreli
 * anahtarı yeniler; örnek çökerse anahtar en geç 90 sn'de düşer. Son bağlantı kapanınca
 * bütün örneklere sorulur, kimse kalmadıysa "son görülme" yazılır ve izleyenlere duyurulur.
 * Redis hatası mesajlaşmayı durdurmaz: durum bilinmiyor (çevrimdışı) görünür.
 */
@Injectable()
export class PresenceService implements OnModuleDestroy {
  private readonly logger = new Logger(PresenceService.name);
  private readonly local = new Map<string, number>();
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly redis: RedisService,
    private readonly publisher: RealtimePublisher,
  ) {}

  start(): void {
    this.timer ??= setInterval(() => void this.refresh(), REFRESH_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
    this.timer = undefined;
  }

  async connected(publicId: string): Promise<void> {
    const count = (this.local.get(publicId) ?? 0) + 1;
    this.local.set(publicId, count);
    if (count > 1) return;
    await this.safely(async () => {
      await (await this.redis.ready()).set(onlineKey(publicId), '1', 'EX', ONLINE_TTL_SECONDS);
    });
    this.announce(publicId, { online: true, lastSeenAt: null });
  }

  async disconnected(publicId: string, now = new Date()): Promise<void> {
    const count = (this.local.get(publicId) ?? 1) - 1;
    if (count > 0) {
      this.local.set(publicId, count);
      return;
    }
    this.local.delete(publicId);
    const elsewhere = await this.safely(() => this.publisher.connections(publicId));
    if (elsewhere === null || elsewhere > 0) return;
    const lastSeenAt = now.toISOString();
    await this.safely(async () => {
      await (
        await this.redis.ready()
      )
        .multi()
        .del(onlineKey(publicId))
        .set(seenKey(publicId), lastSeenAt, 'EX', LAST_SEEN_TTL_SECONDS)
        .exec();
    });
    this.announce(publicId, { online: false, lastSeenAt });
  }

  async status(publicId: string): Promise<PresenceState> {
    const values = await this.safely(async () =>
      (await this.redis.ready()).mget(onlineKey(publicId), seenKey(publicId)),
    );
    const [online, seen] = values ?? [null, null];
    return online
      ? { online: true, lastSeenAt: null }
      : { online: false, lastSeenAt: seen ?? null };
  }

  /** Bu örnekteki bağlı kullanıcıların anahtarlarını yeniler. */
  async refresh(): Promise<void> {
    if (this.local.size === 0) return;
    await this.safely(async () => {
      const pipeline = (await this.redis.ready()).pipeline();
      for (const publicId of this.local.keys()) {
        pipeline.set(onlineKey(publicId), '1', 'EX', ONLINE_TTL_SECONDS);
      }
      await pipeline.exec();
    });
  }

  private announce(publicId: string, state: PresenceState): void {
    this.publisher.toRoom(presenceRoom(publicId), SERVER_EVENTS.presence, {
      userId: publicId,
      ...state,
    });
  }

  private async safely<T>(work: () => Promise<T>): Promise<T | null> {
    try {
      return await work();
    } catch (error) {
      this.logger.warn(`Çevrimiçi durumu işlenemedi: ${String(error)}`);
      return null;
    }
  }
}
