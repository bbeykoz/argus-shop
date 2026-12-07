import { MARKETS } from '@argus/types';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { configureApp } from '../../src/app.factory.js';
import { AppModule } from '../../src/app.module.js';
import { DatabaseRouter } from '../../src/infra/database-router.js';
import { RedisService } from '../../src/infra/redis.service.js';
import { MailService, type OutgoingMail } from '../../src/mail/mail.service.js';
import { StorageService, type UploadTicket } from '../../src/storage/storage.service.js';
import { intEnv } from './env.js';

/** Gönderilen e-postaları yakalar (SMTP yerine). */
export class CapturingMail {
  readonly sent: OutgoingMail[] = [];
  sendInBackground(mail: OutgoingMail): void {
    this.sent.push(mail);
  }
  async idle(): Promise<void> {}
  async onModuleDestroy(): Promise<void> {}

  /** Son e-postadaki `#token=` değerini çıkarır. */
  lastToken(to: string): string {
    const mail = this.sent.filter((m) => m.to === to).at(-1);
    const token = mail?.text.match(/#token=([\w.-]+)/)?.[1];
    if (!token) throw new Error(`${to} için token içeren e-posta yok`);
    return decodeURIComponent(token);
  }

  /** Geliştirme SMS sağlayıcısının Mailpit'e (burada belleğe) gönderdiği son kod. */
  lastSmsCode(e164: string): string {
    const to = `${e164.replace(/\D/g, '')}@sms.argus.localhost`;
    const code = this.sent
      .filter((m) => m.to === to)
      .at(-1)
      ?.text.match(/\b(\d{6})\b/)?.[1];
    if (!code) throw new Error(`${e164} için SMS kodu yok`);
    return code;
  }
}

/**
 * Bellek içi depolama: CI'da S3 yok. Gerçek RustFS'e imzalı yükleme compose duman testinde
 * denenir.
 */
export class MemoryStorage {
  readonly objects = new Map<string, { contentType: string; size: number }>();
  createUpload(key: string, contentType: string, contentLength: number): Promise<UploadTicket> {
    return Promise.resolve({
      key,
      uploadUrl: `http://storage.test/${key}`,
      headers: { 'Content-Type': contentType, 'Content-Length': String(contentLength) },
      expiresIn: 600,
    });
  }
  head(key: string): Promise<{ contentType: string; size: number } | undefined> {
    return Promise.resolve(this.objects.get(key));
  }
  readonly bodies = new Map<string, string>();
  put(key: string, body: string, contentType: string): Promise<void> {
    this.objects.set(key, { contentType, size: Buffer.byteLength(body) });
    this.bodies.set(key, body);
    return Promise.resolve();
  }
  delete(key: string): Promise<void> {
    this.objects.delete(key);
    this.bodies.delete(key);
    return Promise.resolve();
  }
  createDownload(key: string, expiresIn: number): Promise<string> {
    return Promise.resolve(`http://storage.test/${key}?expires=${expiresIn}`);
  }
  onModuleDestroy(): void {}
}

export interface Harness {
  readonly app: NestExpressApplication;
  readonly mail: CapturingMail;
  readonly storage: MemoryStorage;
  readonly databases: DatabaseRouter;
  readonly redis: RedisService;
  reset(): Promise<void>;
  close(): Promise<void>;
}

export async function createHarness(overrides: Record<string, string> = {}): Promise<Harness> {
  const env = intEnv(overrides);
  const mail = new CapturingMail();
  const storage = new MemoryStorage();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot(env)] })
    .overrideProvider(MailService)
    .useValue(mail)
    .overrideProvider(StorageService)
    .useValue(storage)
    .compile();
  const app = configureApp(moduleRef.createNestApplication<NestExpressApplication>(), env);
  await app.init();
  const databases = app.get(DatabaseRouter);
  const redis = app.get(RedisService);

  return {
    app,
    mail,
    storage,
    databases,
    redis,
    async reset() {
      for (const market of MARKETS) {
        await databases
          .db(market)
          .$executeRawUnsafe(
            'TRUNCATE "User", "Session", "RefreshToken", "OneTimeToken", "RecoveryCode", "Consent", "LegalDocument", "AuditLog", "Profile", "IdentityVerification", "BankAccount", "BusinessProfile", "DataRequest" CASCADE',
          );
      }
      await (await redis.ready()).flushdb();
      mail.sent.length = 0;
      storage.objects.clear();
      storage.bodies.clear();
    },
    async close() {
      await app.close();
    },
  };
}
