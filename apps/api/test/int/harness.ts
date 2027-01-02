import { MARKETS } from '@argus/types';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { configureApp } from '../../src/app.factory.js';
import { AppModule } from '../../src/app.module.js';
import { MarketSettingsService } from '../../src/settings/market-settings.service.js';
import { DatabaseRouter } from '../../src/infra/database-router.js';
import { RedisService } from '../../src/infra/redis.service.js';
import { MailService, type OutgoingMail } from '../../src/mail/mail.service.js';
import { StorageService } from '../../src/storage/storage.service.js';
import { MemoryStorage } from '../memory-storage.js';
import { intEnv } from './env.js';
import { ModerationRulesService } from '../../src/moderation/moderation-rules.service.js';
import { NotificationDeliveryService } from '../../src/notifications/notification-delivery.service.js';

/** Gönderilen e-postaları yakalar (SMTP yerine). */
export class CapturingMail {
  readonly sent: OutgoingMail[] = [];
  sendInBackground(mail: OutgoingMail): void {
    this.sent.push(mail);
  }
  /** Bildirim gönderimi (kuyruk işi) e-postayı doğrudan gönderir. */
  async send(mail: OutgoingMail): Promise<void> {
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
export interface Harness {
  readonly app: NestExpressApplication;
  readonly mail: CapturingMail;
  readonly storage: MemoryStorage;
  readonly databases: DatabaseRouter;
  readonly redis: RedisService;
  reset(): Promise<void>;
  /** Bekleyen bildirim gönderimlerini (kuyruk worker'ı yerine) hemen çalıştırır. */
  deliverNotifications(): Promise<void>;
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
  const app = configureApp(
    moduleRef.createNestApplication<NestExpressApplication>({ rawBody: true }),
    env,
  );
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
            'TRUNCATE "User", "SocialAccount", "Session", "RefreshToken", "OneTimeToken", "RecoveryCode", "Consent", "LegalDocument", "FaqItem", "AuditLog", "Profile", "IdentityVerification", "BankAccount", "BusinessProfile", "DataRequest", "ModerationRule", "SearchOutbox", "Order", "OrderEvent", "LedgerAccount", "JournalEntry", "Posting", "IdempotencyKey", "Payment", "GroupPayment", "CheckoutGroup", "Coupon", "CouponRedemption", "Invite", "NewsletterIssue", "PaymentWebhookEvent", "PaymentCommand", "Shipment", "ShipmentEvent", "ShippingWebhookEvent", "Withdrawal", "ReconciliationRun", "ReconciliationIssue", "DigitalCode", "DigitalCodeUpload", "DigitalCodeView", "Dispute", "DisputeEvidence", "DsaNotice", "PhishingDomain", "ReportExport", "Invoice", "InvoiceLine", "InvoiceSequence", "PromotionPurchase", "ListingPromotion", "StorePurchase", "StoreCreditGrant", "StoreMember", "StoreInvite", "StoreActivity", "AdCampaign", "AdCreative", "AdDailyStat", "MarketSetting", "MarketSettingChange", "AnalyticsActiveDay", "AnalyticsViewDay", "PropertyIndexPoint" CASCADE',
          );
        app.get(ModerationRulesService).invalidate(market);
      }
      // Panelden kaydedilmiş market ayarları bir önceki testten kalmasın (ADR-0064).
      await app.get(MarketSettingsService).reloadAll();
      await (await redis.ready()).flushdb();
      mail.sent.length = 0;
      storage.objects.clear();
      storage.bodies.clear();
      storage.binaries.clear();
    },
    async deliverNotifications() {
      const deliveries = app.get(NotificationDeliveryService);
      for (const market of MARKETS) {
        const pending = await databases.db(market).notificationDelivery.findMany({
          where: { status: 'PENDING' },
          orderBy: { createdAt: 'asc' },
          select: { id: true },
        });
        for (const { id } of pending) await deliveries.deliver(market, id);
      }
    },
    async close() {
      await app.close();
    },
  };
}
