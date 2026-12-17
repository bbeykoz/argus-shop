import { getMarketConfig } from '@argus/config';
import type { Market } from '@argus/types';
import { Injectable, Logger } from '@nestjs/common';
import { DatabaseRouter } from '../infra/database-router.js';
import { RedisService } from '../infra/redis.service.js';
import { PUBLIC_STATUSES } from '../listings/listing-rules.js';
import { localDate } from '../orders/deadlines.js';
import {
  ACTIVE_TTL_SECONDS,
  activeKey,
  monthKeys,
  VIEWS_TTL_SECONDS,
  viewsKey,
} from './analytics-rules.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Süreç içi tekilleştirme sınırı: dolunca boşaltılır (Redis yine tekilleştirir). */
const SEEN_LIMIT = 100_000;

export interface ActiveCount {
  readonly users: number;
  readonly monthlyUsers: number;
}

/**
 * Çerezsiz ölçüm (Faz 8k, ADR-0063). Hiçbir sayım isteği bozmaz: Redis yoksa sayım atlanır.
 * - Aktif kullanıcı: giriş yapmış her istekte kullanıcı kimliği günün HyperLogLog'una eklenir.
 *   HyperLogLog yalnızca yaklaşık tekil sayı verir; kimlikler geri okunamaz ve saklanmaz.
 * - İlan görüntüleme: ilan sayfasından gelen bildirim, ilanın kategorisinin sayacını artırır.
 *   Ziyaretçi tekilleştirilmez (toplam sayı); ilan sahibinin kendi görüntülemesini web göndermez.
 */
@Injectable()
export class AnalyticsTracker {
  private readonly logger = new Logger(AnalyticsTracker.name);
  /** Bu süreçte bugün sayılmış kullanıcılar: her istekte Redis'e gitmemek için. */
  private readonly seen = new Set<string>();

  constructor(
    private readonly redis: RedisService,
    private readonly databases: DatabaseRouter,
  ) {}

  async touch(market: Market, userId: string, now = new Date()): Promise<void> {
    const config = getMarketConfig(market);
    if (!config.analytics.enabled) return;
    const day = localDate(now, config.timeZone);
    const marker = `${market}:${day}:${userId}`;
    if (this.seen.has(marker)) return;
    if (this.seen.size >= SEEN_LIMIT) this.seen.clear();
    try {
      const client = await this.redis.ready();
      const key = activeKey(market, day);
      await client.pfadd(key, userId);
      await client.expire(key, ACTIVE_TTL_SECONDS);
      this.seen.add(marker);
    } catch (error) {
      this.logger.warn(`Aktif kullanıcı sayımı atlandı (Redis): ${String(error)}`);
    }
  }

  /** Yayındaki (herkese açık) ilanın görüntülenmesi. Sayıldıysa `true`. */
  async recordView(market: Market, listingId: string, now = new Date()): Promise<boolean> {
    const config = getMarketConfig(market);
    if (!config.analytics.enabled || !UUID.test(listingId)) return false;
    const listing = await this.databases.db(market).listing.findUnique({
      where: { id: listingId },
      select: { status: true, categoryId: true },
    });
    if (!listing || !PUBLIC_STATUSES.includes(listing.status)) return false;
    try {
      const client = await this.redis.ready();
      const key = viewsKey(market, localDate(now, config.timeZone));
      await client.hincrby(key, listing.categoryId, 1);
      await client.expire(key, VIEWS_TTL_SECONDS);
      return true;
    } catch (error) {
      this.logger.warn(`Görüntüleme sayımı atlandı (Redis): ${String(error)}`);
      return false;
    }
  }

  /** Günün aktif kullanıcı sayıları (Redis'ten). Redis yoksa `null`. */
  async active(market: Market, day: string): Promise<ActiveCount | null> {
    try {
      const client = await this.redis.ready();
      const users = await client.pfcount(activeKey(market, day));
      const monthly = await client.pfcount(...monthKeys(market, day));
      // HyperLogLog yaklaşıktır: birleşim tek günden küçük görünmesin.
      return { users, monthlyUsers: Math.max(users, monthly) };
    } catch (error) {
      this.logger.warn(`Aktif kullanıcı okunamadı (Redis): ${String(error)}`);
      return null;
    }
  }

  /** Günün kategori bazında görüntülemeleri (Redis'ten). Redis yoksa `null`. */
  async views(market: Market, day: string): Promise<Map<string, number> | null> {
    try {
      const client = await this.redis.ready();
      const hash = await client.hgetall(viewsKey(market, day));
      return new Map(
        Object.entries(hash)
          .filter(([categoryId]) => UUID.test(categoryId))
          .map(([categoryId, value]) => [categoryId, Math.max(0, Number(value) || 0)]),
      );
    } catch (error) {
      this.logger.warn(`Görüntüleme okunamadı (Redis): ${String(error)}`);
      return null;
    }
  }
}
