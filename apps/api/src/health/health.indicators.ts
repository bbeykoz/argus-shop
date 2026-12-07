import type { Market } from '@argus/types';
import { Inject, Injectable } from '@nestjs/common';
import { HealthIndicatorService } from '@nestjs/terminus';
import { ENV, type Env } from '../config/env.js';
import { probeHttp, withTimeout } from '../infra/http-probe.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { RedisService } from '../infra/redis.service.js';

export const HEALTH_TIMEOUT_MS = 2_000;

/**
 * Bağımlı servislerin hazır olup olmadığını denetler. Hata mesajı yanıtta döner; bağlantı
 * dizesi gibi gizli bilgiler mesaja eklenmez.
 */
@Injectable()
export class DependencyIndicators {
  constructor(
    private readonly health: HealthIndicatorService,
    private readonly databases: DatabaseRouter,
    private readonly redis: RedisService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  private async run<const K extends string>(key: K, probe: () => Promise<void>) {
    const indicator = this.health.check(key);
    try {
      await withTimeout(probe(), HEALTH_TIMEOUT_MS);
      return indicator.up();
    } catch (error) {
      return indicator.down({
        message: error instanceof Error ? error.message : 'bilinmeyen hata',
      });
    }
  }

  /** `database_tr`, `database_bg`: her marketin veritabanı ayrı raporlanır. */
  database(market: Market) {
    return this.run(`database_${market.toLowerCase()}`, () => this.databases.ping(market));
  }

  redisCheck() {
    return this.run('redis', () => this.redis.ping());
  }

  search() {
    return this.run('search', () =>
      probeHttp(new URL('/_cluster/health', this.env.ELASTICSEARCH_URL).href, HEALTH_TIMEOUT_MS),
    );
  }

  storage() {
    return this.run('storage', () =>
      probeHttp(new URL(this.env.S3_HEALTH_PATH, this.env.S3_ENDPOINT).href, HEALTH_TIMEOUT_MS),
    );
  }
}
