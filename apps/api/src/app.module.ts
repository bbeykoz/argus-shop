import { ListingSuggestionsModule } from './listing-suggestions/listing-suggestions.module.js';
import { randomUUID } from 'node:crypto';
import { type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { SentryModule } from '@sentry/nestjs/setup';
import { LoggerModule } from 'nestjs-pino';
import { AuthModule } from './auth/auth.module.js';
import { AUTH_THROTTLE } from './auth/decorators.js';
import { JwtAuthGuard } from './auth/jwt-auth.guard.js';
import { AppExceptionFilter } from './common/app-exception.filter.js';
import { CacheControlInterceptor } from './common/cache-control.js';
import { MetricsModule } from './metrics/metrics.module.js';
import { ConfigModule } from './config/config.module.js';
import type { Env } from './config/env.js';
import { RequestContextMiddleware } from './context/request-context.middleware.js';
import { HealthModule } from './health/health.module.js';
import { HelloController } from './hello/hello.controller.js';
import { InfraModule } from './infra/infra.module.js';
import { FinanceModule } from './finance/finance.module.js';
import { FinanceReportsModule } from './finance-reports/finance-reports.module.js';
import { BoardsModule } from './boards/boards.module.js';
import { GarageModule } from './garage/garage.module.js';
import { HolidayModule } from './holiday/holiday.module.js';
import { ViewingsModule } from './viewings/viewings.module.js';
import { InvoicesModule } from './invoices/invoices.module.js';
import { CouponsModule } from './coupons/coupons.module.js';
import { MultiBuyModule } from './multi-buy/multi-buy.module.js';
import { InvitesModule } from './invites/invites.module.js';
import { NewsletterModule } from './newsletter/newsletter.module.js';
import { SocialModule } from './social/social.module.js';
import { PromotionsModule } from './promotions/promotions.module.js';
import { StoreActivityInterceptor } from './stores/store-activity.interceptor.js';
import { ActivityInterceptor } from './analytics/activity.interceptor.js';
import { AnalyticsModule } from './analytics/analytics.module.js';
import { MarketSettingsModule } from './settings/market-settings.module.js';
import { TransparencyModule } from './transparency/transparency.module.js';
import { FaqModule } from './faq/faq.module.js';
import { LegalModule } from './legal/legal.module.js';
import { MaintenanceModule } from './maintenance/maintenance.module.js';
import { CurrentTermsGuard } from './legal/current-terms.guard.js';
import { StoreDelegationGuard } from './stores/store-delegation.js';
import { StoresModule } from './stores/stores.module.js';
import { AdsModule } from './ads/ads.module.js';
import { FavoritesModule } from './favorites/favorites.module.js';
import { ListingVideosModule } from './listing-videos/listing-videos.module.js';
import { ListingsModule } from './listings/listings.module.js';
import { MessagingModule } from './messaging/messaging.module.js';
import { OrdersModule } from './orders/orders.module.js';
import { BuyRequestsModule } from './buy-requests/buy-requests.module.js';
import { CartModule } from './cart/cart.module.js';
import { DigitalModule } from './digital/digital.module.js';
import { ArbitrationModule } from './disputes/arbitration.module.js';
import { PaymentsModule } from './payments/payments.module.js';
import { RealtimeModule } from './realtime/realtime.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { RiskReviewModule } from './risk/risk-review.module.js';
import { AccountStandingGuard } from './penalties/account-standing.guard.js';
import { PenaltiesModule } from './penalties/penalties.module.js';
import { StandingModule } from './penalties/standing.module.js';
import { DsaModule } from './dsa/dsa.module.js';
import { QuestionsModule } from './questions/questions.module.js';
import { ReviewsModule } from './reviews/reviews.module.js';
import { SupportModule } from './support/support.module.js';
import { PhishingModule } from './phishing/phishing.module.js';
import { StaffAdminModule } from './staff-admin/staff-admin.module.js';
import { AddressesModule } from './addresses/addresses.module.js';
import { SavedSearchesModule } from './saved-searches/saved-searches.module.js';
import { KycModule } from './kyc/kyc.module.js';
import { RequireKycGuard } from './kyc/require-kyc.guard.js';
import { StaffGuard } from './staff/staff.guard.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { RedisService } from './infra/redis.service.js';
import { RedisThrottlerStorage } from './throttle/redis-throttler.storage.js';
import { PlacesModule } from './places/places.module.js';
import { FollowsModule } from './follows/follows.module.js';
import { PropertyIndexModule } from './property-index/property-index.module.js';
import { SearchTrendsModule } from './search-trends/search-trends.module.js';
import { SearchModule } from './search/search.module.js';
import { PhoneModule } from './phone/phone.module.js';
import { PrivacyModule } from './privacy/privacy.module.js';
import { UsersModule } from './users/users.module.js';
import { BulkUploadModule } from './bulk-upload/bulk-upload.module.js';
import { VariantsModule } from './variants/variants.module.js';

const REQUEST_ID_HEADER = 'x-request-id';
const SAFE_REQUEST_ID = /^[\w-]{8,64}$/;

@Module({})
export class AppModule implements NestModule {
  static forRoot(env: Env) {
    return {
      module: AppModule,
      imports: [
        SentryModule.forRoot(),
        ConfigModule.forRoot(env),
        LoggerModule.forRoot({
          pinoHttp: {
            level: env.LOG_LEVEL,
            ...(env.LOG_PRETTY ? { transport: { target: 'pino-pretty' } } : {}),
            // Gelen istek kimliğini yalnızca güvenli biçimdeyse kabul et (log enjeksiyonuna karşı).
            genReqId: (req, res) => {
              const incoming = req.headers[REQUEST_ID_HEADER];
              const id =
                typeof incoming === 'string' && SAFE_REQUEST_ID.test(incoming)
                  ? incoming
                  : randomUUID();
              res.setHeader(REQUEST_ID_HEADER, id);
              return id;
            },
            redact: {
              paths: [
                'req.headers.authorization',
                'req.headers.cookie',
                'res.headers["set-cookie"]',
              ],
              // İstek gövdeleri loglanmaz (pino-http varsayılanı); parola/token loga düşmez.
              censor: '[GİZLİ]',
            },
            autoLogging: { ignore: (req) => req.url?.startsWith('/health') ?? false },
          },
        }),
        InfraModule,
        ThrottlerModule.forRootAsync({
          inject: [RedisService],
          useFactory: (redis: RedisService) => ({
            storage: new RedisThrottlerStorage(redis),
            throttlers: [
              { name: 'default', ttl: env.THROTTLE_TTL_MS, limit: env.THROTTLE_LIMIT },
              {
                name: 'auth',
                ttl: env.AUTH_THROTTLE_TTL_MS,
                limit: env.AUTH_THROTTLE_LIMIT,
                // Yalnızca @AuthThrottle() işaretli uçlarda.
                skipIf: (context) =>
                  !Reflect.getMetadata(AUTH_THROTTLE, context.getClass()) &&
                  !Reflect.getMetadata(AUTH_THROTTLE, context.getHandler()),
              },
            ],
          }),
        }),
        HealthModule,
        AuthModule,
        UsersModule,
        GarageModule,
        ViewingsModule,
        BoardsModule,
        HolidayModule,
        PhoneModule,
        KycModule,
        PrivacyModule,
        CatalogModule,
        ListingSuggestionsModule,
        PlacesModule,
        ListingsModule,
        ListingVideosModule,
        VariantsModule,
        BulkUploadModule,
        SearchModule,
        SearchTrendsModule,
        PropertyIndexModule,
        FollowsModule,
        BuyRequestsModule,
        FavoritesModule,
        SavedSearchesModule,
        ReportsModule,
        RealtimeModule,
        NotificationsModule,
        MessagingModule,
        PaymentsModule,
        OrdersModule,
        AddressesModule,
        CartModule,
        DigitalModule,
        ArbitrationModule,
        RiskReviewModule,
        StandingModule,
        PenaltiesModule,
        DsaModule,
        PhishingModule,
        StaffAdminModule,
        FinanceModule,
        FinanceReportsModule,
        InvoicesModule,
        CouponsModule,
        MultiBuyModule,
        InvitesModule,
        SocialModule,
        NewsletterModule,
        PromotionsModule,
        StoresModule,
        AdsModule,
        ReviewsModule,
        QuestionsModule,
        SupportModule,
        AnalyticsModule,
        MarketSettingsModule,
        TransparencyModule,
        LegalModule,
        FaqModule,
        MaintenanceModule,
        MetricsModule,
      ],
      controllers: [HelloController],
      providers: [
        // Sıra önemli: rate limit → kimlik doğrulama → mağaza adına işlem → hesap durumu → KYC
        // seviyesi → personel yetkisi.
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useExisting: JwtAuthGuard },
        { provide: APP_GUARD, useClass: StoreDelegationGuard },
        { provide: APP_GUARD, useExisting: AccountStandingGuard },
        { provide: APP_GUARD, useClass: RequireKycGuard },
        { provide: APP_GUARD, useClass: CurrentTermsGuard },
        { provide: APP_GUARD, useClass: StaffGuard },
        { provide: APP_INTERCEPTOR, useClass: StoreActivityInterceptor },
        { provide: APP_INTERCEPTOR, useClass: ActivityInterceptor },
        { provide: APP_INTERCEPTOR, useClass: CacheControlInterceptor },
        { provide: APP_FILTER, useClass: AppExceptionFilter },
      ],
    };
  }

  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestContextMiddleware).forRoutes('*path');
  }
}
