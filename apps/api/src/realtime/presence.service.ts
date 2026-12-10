import type { PresenceState } from '@argus/types';
import { decodeId, SERVER_EVENTS } from '@argus/types';
import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { DatabaseRouter } from '../infra/database-router.js';
import { RedisService } from '../infra/redis.service.js';
import { presenceRoom, RealtimePublisher } from './realtime.publisher.js';

/** Çevrimiçi anahtarının ömrü; bağlı kullanıcılar için `REFRESH_MS`'de bir yenilenir. */
const ONLINE_TTL_SECONDS = 90;
const REFRESH_MS = 30_000;
/** Son görülme bilgisi en çok bu kadar tutulur (veri minimizasyonu). */
const LAST_SEEN_TTL_SECONDS = 30 * 24 * 3600;
const onlineKey = (publicId: string) => `rt:online:${publicId}`;
const seenKey = (publicId: string) => `rt:seen:${publicId}`;
const HIDDEN: PresenceState = { online: false, lastSeenAt: null };

/**
 * Çevrimiçi durumu (ADR-0026). Her API örneği kendi bağlantılarını sayar ve Redis'teki süreli
 * anahtarı yeniler; örnek çökerse anahtar en geç 90 sn'de düşer. Son bağlantı kapanınca
 * bütün örneklere sorulur, kimse kalmadıysa "son görülme" yazılır ve izleyenlere duyurulur.
 * Redis hatası mesajlaşmayı durdurmaz: durum bilinmiyor (çevrimdışı) görünür.
 *
 * Kullanıcı çevrimiçi durumunu gizleyebilir (Faz 6h, ADR-0043): gizliyken her yerde (mesajlaşma,
 * mağaza sayfası) çevrimdışı ve son görülmesi bilinmiyor görünür, değişiklik duyurulmaz.
 */
@Injectable()
export class PresenceService implements OnModuleDestroy {
  private readonly logger = new Logger(PresenceService.name);
  private readonly local = new Map<string, number>();
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly redis: RedisService,
    private readonly publisher: RealtimePublisher,
    private readonly databases: DatabaseRouter,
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
    await this.markOnline(publicId);
    await this.announce(publicId, { online: true, lastSeenAt: null });
  }

  async disconnected(publicId: string, now = new Date()): Promise<void> {
    const count = (this.local.get(publicId) ?? 1) - 1;
    if (count > 0) {
      this.local.set(publicId, count);
      return;
    }
    this.local.delete(publicId);
    const elsewhere = await this.safely(() => this.publisher.connections(publicId));
    // Sayfa geçişinde soket kapanıp hemen yeniden açılır: yeni bağlantı bu bekleme sırasında
    // gelmişse çevrimiçi anahtarı silinmez (yoksa açık sohbetteki kullanıcı çevrimdışı görünür).
    if (elsewhere === null || elsewhere > 0 || this.local.has(publicId)) return;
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
    if (this.local.has(publicId)) {
      // Yazma sırasında yeniden bağlandı: silinen anahtarı geri koy.
      await this.markOnline(publicId);
      return;
    }
    await this.announce(publicId, { online: false, lastSeenAt });
  }

  private async markOnline(publicId: string): Promise<void> {
    await this.safely(async () => {
      await (await this.redis.ready()).set(onlineKey(publicId), '1', 'EX', ONLINE_TTL_SECONDS);
    });
  }

  /** Başkalarına gösterilen durum; gizleyen kullanıcı çevrimdışı ve son görülmesiz. */
  async status(publicId: string): Promise<PresenceState> {
    if (await this.hidden(publicId)) return HIDDEN;
    return this.actual(publicId);
  }

  /**
   * Kullanıcı ayarı değiştirdi: izleyenlere hemen yeni görünen durum duyurulur (gizlenince
   * çevrimdışı, açılınca gerçek durum).
   */
  async visibilityChanged(publicId: string, visible: boolean): Promise<void> {
    const state = visible ? await this.actual(publicId) : HIDDEN;
    this.publish(publicId, state);
  }

  private async actual(publicId: string): Promise<PresenceState> {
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

  private async announce(publicId: string, state: PresenceState): Promise<void> {
    if (await this.hidden(publicId)) return;
    this.publish(publicId, state);
  }

  private publish(publicId: string, state: PresenceState): void {
    this.publisher.toRoom(presenceRoom(publicId), SERVER_EVENTS.presence, {
      userId: publicId,
      ...state,
    });
  }

  /** Profilde çevrimiçi durumu gizli mi (kimlik çözülemezse veya okunamazsa görünür). */
  private async hidden(publicId: string): Promise<boolean> {
    const decoded = decodeId(publicId);
    if (!decoded) return false;
    const profile = await this.safely(() =>
      this.databases.db(decoded.market).profile.findUnique({
        where: { userId: decoded.uuid },
        select: { showOnlineStatus: true },
      }),
    );
    return profile?.showOnlineStatus === false;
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
