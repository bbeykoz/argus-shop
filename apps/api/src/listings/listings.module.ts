import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { PlacesModule } from '../places/places.module.js';
import { UsersModule } from '../users/users.module.js';
import { ListingsModerationController } from './listings-moderation.controller.js';
import { MyListingsController, PublicListingsController } from './listings.controller.js';
import { ListingPhotosService } from './listing-photos.service.js';
import { ListingsQueue } from './listings.queue.js';
import { PhotoProcessor } from './photo-processor.service.js';
import { PhotoQueue } from './photo.queue.js';
import { ListingsService } from './listings.service.js';

@Module({
  imports: [CatalogModule, PlacesModule, UsersModule],
  controllers: [MyListingsController, PublicListingsController, ListingsModerationController],
  providers: [ListingsService, ListingsQueue, ListingPhotosService, PhotoProcessor, PhotoQueue],
  exports: [ListingsService, PhotoProcessor],
})
export class ListingsModule {}
