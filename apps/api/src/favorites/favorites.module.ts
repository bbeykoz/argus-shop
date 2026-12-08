import { Module } from '@nestjs/common';
import { ListingsModule } from '../listings/listings.module.js';
import { FavoriteListsController, FavoritesController } from './favorites.controller.js';
import { FavoritesService } from './favorites.service.js';
import { PriceDropQueue } from './price-drops.queue.js';
import { PriceDropService } from './price-drops.service.js';

@Module({
  imports: [ListingsModule],
  controllers: [FavoritesController, FavoriteListsController],
  providers: [FavoritesService, PriceDropService, PriceDropQueue],
  exports: [PriceDropService],
})
export class FavoritesModule {}
