import { Global, Module } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { ENV, type Env } from '../config/env.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { MailService } from '../mail/mail.service.js';
import { DevSmsProvider } from '../sms/dev-sms.provider.js';
import { SmsProvider } from '../sms/sms.provider.js';
import { StorageService } from '../storage/storage.service.js';
import { DatabaseRouter } from './database-router.js';
import { RedisService } from './redis.service.js';

/** `SMS_PROVIDER` değeri → sağlayıcı. Gerçek sağlayıcılar buraya eklenir. */
const SMS_PROVIDERS: Record<Env['SMS_PROVIDER'], (mail: MailService) => SmsProvider> = {
  dev: (mail) => new DevSmsProvider(mail),
};

/**
 * Uygulama genelinde paylaşılan altyapı: veritabanları, Redis, şifreleme, e-posta, SMS, dosya
 * depolama, denetim.
 */
@Global()
@Module({
  providers: [
    DatabaseRouter,
    RedisService,
    PiiCrypto,
    MailService,
    AuditService,
    StorageService,
    {
      provide: SmsProvider,
      inject: [ENV, MailService],
      useFactory: (env: Env, mail: MailService) => SMS_PROVIDERS[env.SMS_PROVIDER](mail),
    },
  ],
  exports: [
    DatabaseRouter,
    RedisService,
    PiiCrypto,
    MailService,
    AuditService,
    SmsProvider,
    StorageService,
  ],
})
export class InfraModule {}
