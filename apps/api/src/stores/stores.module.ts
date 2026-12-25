import { Module } from '@nestjs/common';
import { PaymentsModule } from '../payments/payments.module.js';
import { SearchModule } from '../search/search.module.js';
import { StoreFollowDigestService } from './store-follow-digest.service.js';
import { StoreFollowsService } from './store-follows.service.js';
import { StoreShelvesService } from './store-shelves.service.js';
import { StoreSubscriptionsService } from './store-subscriptions.service.js';
import { StoreMembersService } from './store-members.service.js';
import {
  AdminStoresController,
  MyStoreController,
  FollowedStoresController,
  PublicStoresController,
  StoreFollowController,
  StoreMembershipsController,
  StoreTeamController,
} from './stores.controller.js';
import { StoresQueue } from './stores.queue.js';
import { StoresService } from './stores.service.js';

/** Kurumsal mağaza vitrini, abonelikleri ve çalışanları (Faz 8f, ADR-0057, ADR-0058). */
@Module({
  imports: [PaymentsModule, SearchModule],
  controllers: [
    MyStoreController,
    StoreTeamController,
    StoreMembershipsController,
    PublicStoresController,
    StoreFollowController,
    FollowedStoresController,
    AdminStoresController,
  ],
  providers: [
    StoresService,
    StoreSubscriptionsService,
    StoreMembersService,
    StoreFollowsService,
    StoreFollowDigestService,
    StoreShelvesService,
    StoresQueue,
  ],
  exports: [StoresService, StoreFollowDigestService],
})
export class StoresModule {}
