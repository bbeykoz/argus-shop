import { Module } from '@nestjs/common';
import { ENV, type Env } from '../config/env.js';
import { IP_REPUTATION_PROVIDERS, IpReputationProvider } from './ip-reputation.provider.js';
import { RiskService } from './risk.service.js';

/** Dolandırıcılık skoru (Faz 7d, ADR-0047). İnceleme kuyruğu `RiskReviewModule` içinde. */
@Module({
  providers: [
    RiskService,
    {
      provide: IpReputationProvider,
      inject: [ENV],
      useFactory: (env: Env) => IP_REPUTATION_PROVIDERS[env.IP_REPUTATION_PROVIDER](),
    },
  ],
  exports: [RiskService],
})
export class RiskModule {}
