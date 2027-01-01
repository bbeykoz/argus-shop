import { Module } from '@nestjs/common';
import { RiskModule } from '../risk/risk.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { DeliveryStatsService } from '../digital/delivery-stats.service.js';
import { ModerationModule } from '../moderation/moderation.module.js';
import { PlacesModule } from '../places/places.module.js';
import { UsersModule } from '../users/users.module.js';
import { DuplicatePhotoFinder } from './duplicate-photos.js';
import { ListingModeration } from './listing-moderation.service.js';
import { ListingsModerationController } from './listings-moderation.controller.js';
import {
  ListingNumbersController,
  MyListingsController,
  PublicListingsController,
  SellerListingsController,
} from './listings.controller.js';
import { ListingPhotosService } from './listing-photos.service.js';
import { ListingsQueue } from './listings.queue.js';
import { PhotoProcessor } from './photo-processor.service.js';
import { PhotoQueue } from './photo.queue.js';
import { ListingsService } from './listings.service.js';

@Module({
  imports: [CatalogModule, PlacesModule, UsersModule, ModerationModule, RiskModule],
  controllers: [
    MyListingsController,
    PublicListingsController,
    ListingNumbersController,
    SellerListingsController,
    ListingsModerationController,
  ],
  providers: [
    ListingsService,
    ListingsQueue,
    ListingPhotosService,
    PhotoProcessor,
    PhotoQueue,
    ListingModeration,
    DuplicatePhotoFinder,
    DeliveryStatsService,
  ],
  exports: [ListingsService, PhotoProcessor],
})
export class ListingsModule {}
