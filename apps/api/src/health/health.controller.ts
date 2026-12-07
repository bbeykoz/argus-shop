import { MARKETS } from '@argus/types';
import { Controller, Get } from '@nestjs/common';
import { Public } from '../auth/decorators.js';
import { HealthCheck, HealthCheckService } from '@nestjs/terminus';
import { SkipThrottle } from '@nestjs/throttler';
import { DependencyIndicators } from './health.indicators.js';

@Public()
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly indicators: DependencyIndicators,
  ) {}

  /** Canlılık: süreç ayakta mı? Bağımlılıklara bakmaz (orkestratör yeniden başlatma kararı için). */
  @Get()
  liveness() {
    return { status: 'ok', uptimeSeconds: Math.round(process.uptime()) };
  }

  /** Hazırlık: Postgres, Redis, arama motoru ve S3 erişilebilir mi? Biri kapalıysa 503. */
  @Get('ready')
  @HealthCheck()
  readiness() {
    return this.health.check([
      ...MARKETS.map((market) => () => this.indicators.database(market)),
      () => this.indicators.redisCheck(),
      () => this.indicators.search(),
      () => this.indicators.storage(),
    ]);
  }
}
