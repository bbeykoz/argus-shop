import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { DigitalModule } from '../digital/digital.module.js';
import { ListingsModule } from '../listings/listings.module.js';
import { PlacesModule } from '../places/places.module.js';
import { VariantsModule } from '../variants/variants.module.js';
import { BulkUploadController } from './bulk-upload.controller.js';
import { BulkUploadService } from './bulk-upload.service.js';
import { PriceSheetController } from './price-sheet.controller.js';
import { PriceSheetService } from './price-sheet.service.js';

/** Excel ile toplu ürün yükleme (ADR-0139), toplu fiyat ve stok güncelleme (ADR-0151). */
@Module({
  imports: [CatalogModule, PlacesModule, ListingsModule, DigitalModule, VariantsModule],
  controllers: [BulkUploadController, PriceSheetController],
  providers: [BulkUploadService, PriceSheetService],
})
export class BulkUploadModule {}
