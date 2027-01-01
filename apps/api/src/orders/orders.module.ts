import { MARKETS, type Market } from '@argus/types';
import { Module } from '@nestjs/common';
import { RiskModule } from '../risk/risk.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { CouponsModule } from '../coupons/coupons.module.js';
import { ENV, perMarket, type Env } from '../config/env.js';
import { DisputeDecisionsService } from '../disputes/dispute-decisions.service.js';
import { DisputesController } from '../disputes/disputes.controller.js';
import { DisputesService } from '../disputes/disputes.service.js';
import { MultiBuyModule } from '../multi-buy/multi-buy.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { CarrierProviders, type CarrierProvider } from '../shipping/carrier.provider.js';
import { DevCarrierProvider } from '../shipping/dev-carrier.provider.js';
import {
  DevShipmentsController,
  ShippingWebhooksController,
} from '../shipping/shipping.controller.js';
import { ShippingWebhooksService } from '../shipping/shipping-webhooks.service.js';
import { ShippingService } from '../shipping/shipping.service.js';
import { OrderTimersQueue } from './order-timers.queue.js';
import { OrderTimersService } from './order-timers.service.js';
import { OrdersController } from './orders.controller.js';
import { OrdersService } from './orders.service.js';

const perMarketMap = <T>(build: (market: Market) => T) =>
  Object.fromEntries(MARKETS.map((m) => [m, build(m)])) as Record<Market, T>;

/** Siparişler, kargo, zamanlayıcılar (Faz 5c, ADR-0032) ve uyuşmazlık (Faz 7a, ADR-0044). */
@Module({
  imports: [PaymentsModule, CatalogModule, CouponsModule, MultiBuyModule, RiskModule],
  controllers: [
    OrdersController,
    DisputesController,
    ShippingWebhooksController,
    DevShipmentsController,
  ],
  providers: [
    OrdersService,
    DisputesService,
    DisputeDecisionsService,
    ShippingService,
    ShippingWebhooksService,
    OrderTimersService,
    OrderTimersQueue,
    {
      provide: CarrierProviders,
      inject: [ENV],
      useFactory: (env: Env) => {
        const dev = new DevCarrierProvider(
          perMarketMap((m) => perMarket(env, 'CARGO_WEBHOOK_SECRET', m)),
        );
        const byName: Record<Env['CARGO_PROVIDER_TR'], CarrierProvider> = { dev };
        return new CarrierProviders(
          perMarketMap((m) => byName[perMarket(env, 'CARGO_PROVIDER', m)]),
        );
      },
    },
  ],
  exports: [OrdersService, DisputesService, DisputeDecisionsService, CarrierProviders],
})
export class OrdersModule {}
