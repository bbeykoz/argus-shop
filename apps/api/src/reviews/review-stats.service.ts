import { getMarketConfig } from '@argus/config';
import type { Market } from '@argus/types';
import { Injectable, Logger } from '@nestjs/common';
import { DatabaseRouter } from '../infra/database-router.js';
import { RedisService } from '../infra/redis.service.js';
import { reviewStats, type ReviewStats } from './review-rules.js';

const cacheKey = (market: Market, sellerId: string) => `review-stats:${market}:${sellerId}`;

/**
 * Satıcının puan istatistikleri (Faz 8i, ADR-0061): yayındaki yorumlardan tek gruplu sorgu
 * (satıcı + durum dizini). Saklanmaz, hesaplanır; sonuç Redis'te `cacheMinutes` tutulur ve her
 * yorum değişikliğinde silinir. Redis yoksa her istekte hesaplanır.
 */
@Injectable()
export class ReviewStatsService {
  private readonly logger = new Logger(ReviewStatsService.name);

  constructor(
    private readonly databases: DatabaseRouter,
    private readonly redis: RedisService,
  ) {}

  async forSeller(market: Market, sellerId: string): Promise<ReviewStats> {
    const rules = getMarketConfig(market).reviews;
    const key = cacheKey(market, sellerId);
    const cached = await this.safely(async () => (await this.redis.ready()).get(key));
    if (cached) return JSON.parse(cached) as ReviewStats;
    const groups = await this.databases.db(market).review.groupBy({
      by: ['rating'],
      where: { sellerId, status: 'PUBLISHED' },
      _count: { _all: true },
    });
    const stats = reviewStats(
      groups.map((g) => ({ rating: g.rating, count: g._count._all })),
      rules,
    );
    await this.safely(async () =>
      (await this.redis.ready()).set(key, JSON.stringify(stats), 'EX', rules.cacheMinutes * 60),
    );
    return stats;
  }

  /** Yorum yazıldı, düzenlendi veya moderasyonla değişti. */
  async invalidate(market: Market, sellerId: string): Promise<void> {
    await this.safely(async () => (await this.redis.ready()).del(cacheKey(market, sellerId)));
  }

  private async safely<T>(work: () => Promise<T>): Promise<T | null> {
    try {
      return await work();
    } catch (error) {
      this.logger.warn(`Puan istatistiği önbelleği kullanılamadı: ${String(error)}`);
      return null;
    }
  }
}
