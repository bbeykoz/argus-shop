import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { PlacesModule } from '../places/places.module.js';
import { SearchModule } from '../search/search.module.js';
import { PropertyIndexController } from './property-index.controller.js';
import { PropertyIndexQueue } from './property-index.queue.js';
import { PropertyIndexService } from './property-index.service.js';

/** Emlak endeksi: il ve ilçelerin metrekare fiyatı, haftalık geçmişi (ADR-0132). */
@Module({
  imports: [CatalogModule, PlacesModule, SearchModule],
  controllers: [PropertyIndexController],
  providers: [PropertyIndexService, PropertyIndexQueue],
})
export class PropertyIndexModule {}
