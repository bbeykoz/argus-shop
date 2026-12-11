import { MARKETS, type Market } from '@argus/types';
import { Module } from '@nestjs/common';
import { ENV, perMarket, type Env } from '../config/env.js';
import { OrderNotifier } from '../orders/order-notifier.service.js';
import { OrderTransitions } from '../orders/order-transitions.service.js';
import { DevPaymentProvider } from './dev-payment.provider.js';
import { PaymentCommandsQueue } from './payment-commands.queue.js';
import { PaymentCommandsService } from './payment-commands.service.js';
import { PaymentProviders, type PaymentProvider } from './payment.provider.js';
import {
  DevPaymentsController,
  PaymentWebhooksController,
  SellerAccountController,
} from './payments.controller.js';
import { PaymentWebhooksService } from './payment-webhooks.service.js';
import { PaymentsService } from './payments.service.js';
import { ReconciliationService } from './reconciliation.service.js';
import { localSettlementRecords } from './settlement-records.js';
import { FeesAdminController, FeesController } from './fees.controller.js';
import { FeesService } from './fees.service.js';
import { WalletController } from './wallet.controller.js';
import { WithdrawalsService } from './withdrawals.service.js';
import { DatabaseRouter } from '../infra/database-router.js';

const perMarketMap = <T>(build: (market: Market) => T) =>
  Object.fromEntries(MARKETS.map((m) => [m, build(m)])) as Record<Market, T>;

/**
 * Güvenli ödeme (Faz 5): sipariş durum makinesi, ödeme kuruluşu, bildirimler ve komutlar
 * (ADR-0030, ADR-0031). Sipariş uçları `OrdersModule`'da (ADR-0032).
 */
@Module({
  controllers: [
    PaymentWebhooksController,
    SellerAccountController,
    DevPaymentsController,
    WalletController,
    FeesController,
    FeesAdminController,
  ],
  providers: [
    OrderTransitions,
    OrderNotifier,
    PaymentsService,
    PaymentWebhooksService,
    PaymentCommandsService,
    PaymentCommandsQueue,
    WithdrawalsService,
    ReconciliationService,
    FeesService,
    {
      provide: PaymentProviders,
      inject: [ENV, DatabaseRouter],
      useFactory: (env: Env, databases: DatabaseRouter) => {
        // Taklit tek örnektir: bütün marketlerin anahtarlarını bilir. Mutabakat raporu platform
        // kayıtlarından üretilir (taklit durum tutmaz).
        const dev = new DevPaymentProvider(
          perMarketMap((m) => perMarket(env, 'PAYMENT_WEBHOOK_SECRET', m)),
          perMarketMap((m) => perMarket(env, 'APP_BASE_URL', m)),
          () => new Date(),
          ({ market, from, to }) => localSettlementRecords(databases.db(market), from, to),
        );
        const byName: Record<Env['PAYMENT_PROVIDER_TR'], PaymentProvider> = { dev };
        return new PaymentProviders(
          perMarketMap((m) => byName[perMarket(env, 'PAYMENT_PROVIDER', m)]),
        );
      },
    },
  ],
  exports: [
    OrderTransitions,
    OrderNotifier,
    PaymentsService,
    FeesService,
    WithdrawalsService,
    PaymentCommandsQueue,
    PaymentProviders,
  ],
})
export class PaymentsModule {}
