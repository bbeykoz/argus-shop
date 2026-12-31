import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { ListingsModule } from '../listings/listings.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { PlacesModule } from '../places/places.module.js';
import { SearchModule } from '../search/search.module.js';
import { GarageController } from './garage.controller.js';
import { GarageQueue } from './garage.queue.js';
import { GarageService } from './garage.service.js';

/** Garajım ve Evim: tahmini değer, geçmişi ve hatırlatmalar (ADR-0141). */
@Module({
  imports: [CatalogModule, ListingsModule, NotificationsModule, PlacesModule, SearchModule],
  controllers: [GarageController],
  providers: [GarageService, GarageQueue],
})
export class GarageModule {}
