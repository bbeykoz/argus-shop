import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { ListingsModule } from '../listings/listings.module.js';
import { MessagingModule } from '../messaging/messaging.module.js';
import {
  FavoriteOffersController,
  ListingFavoriteOfferController,
} from './favorite-offers.controller.js';
import { FavoriteOffersQueue } from './favorite-offers.queue.js';
import { FavoriteOffersService } from './favorite-offers.service.js';
import { FavoriteListsController, FavoritesController } from './favorites.controller.js';
import { FavoritesService } from './favorites.service.js';
import { PriceDropQueue } from './price-drops.queue.js';
import { PriceDropService } from './price-drops.service.js';

@Module({
  imports: [CatalogModule, ListingsModule, MessagingModule],
  controllers: [
    FavoritesController,
    FavoriteListsController,
    FavoriteOffersController,
    ListingFavoriteOfferController,
  ],
  providers: [
    FavoritesService,
    FavoriteOffersService,
    FavoriteOffersQueue,
    PriceDropService,
    PriceDropQueue,
  ],
  exports: [PriceDropService],
})
export class FavoritesModule {}
