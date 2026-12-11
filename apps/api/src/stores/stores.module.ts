import { Module } from '@nestjs/common';
import { PaymentsModule } from '../payments/payments.module.js';
import { StoreSubscriptionsService } from './store-subscriptions.service.js';
import {
  AdminStoresController,
  MyStoreController,
  PublicStoresController,
} from './stores.controller.js';
import { StoresQueue } from './stores.queue.js';
import { StoresService } from './stores.service.js';

/** Kurumsal mağaza vitrini ve abonelikleri (Faz 8f, ADR-0057). */
@Module({
  imports: [PaymentsModule],
  controllers: [MyStoreController, PublicStoresController, AdminStoresController],
  providers: [StoresService, StoreSubscriptionsService, StoresQueue],
  exports: [StoresService],
})
export class StoresModule {}
