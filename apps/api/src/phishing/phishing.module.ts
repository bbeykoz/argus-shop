import { Global, Module } from '@nestjs/common';
import { ENV, type Env } from '../config/env.js';
import { CertLogProvider, CrtShCertLogProvider, DevCertLogProvider } from './cert-log.provider.js';
import { DevDomainResolver, DomainResolver, SystemDomainResolver } from './domain-resolver.js';
import { PhishingBlocklist } from './phishing-blocklist.service.js';
import { PhishingScanQueue } from './phishing-scan.queue.js';
import { PhishingScanService } from './phishing-scan.service.js';
import { PhishingAdminController, SafetyController } from './phishing.controller.js';
import { PhishingService } from './phishing.service.js';

/**
 * Oltalama koruması (Faz 7f, ADR-0049). Global: mesajlaşma doğrulanmış sahte alan adı
 * listesini (`PhishingBlocklist`) kullanır.
 */
@Global()
@Module({
  controllers: [SafetyController, PhishingAdminController],
  providers: [
    PhishingBlocklist,
    PhishingService,
    PhishingScanService,
    PhishingScanQueue,
    {
      provide: DomainResolver,
      inject: [ENV],
      useFactory: (env: Env) =>
        env.DOMAIN_RESOLVER === 'dns'
          ? new SystemDomainResolver()
          : new DevDomainResolver(env.DEV_PHISHING_DOMAINS),
    },
    {
      provide: CertLogProvider,
      inject: [ENV],
      useFactory: (env: Env) =>
        env.CERT_LOG_PROVIDER === 'crtsh'
          ? new CrtShCertLogProvider()
          : new DevCertLogProvider(env.DEV_PHISHING_DOMAINS),
    },
  ],
  exports: [PhishingBlocklist],
})
export class PhishingModule {}
