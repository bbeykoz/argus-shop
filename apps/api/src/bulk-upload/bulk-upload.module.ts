import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { PlacesModule } from '../places/places.module.js';
import { BulkUploadController } from './bulk-upload.controller.js';
import { BulkUploadService } from './bulk-upload.service.js';

/** Excel veya CSV ile toplu ürün yükleme (ADR-0139). */
@Module({
  imports: [CatalogModule, PlacesModule],
  controllers: [BulkUploadController],
  providers: [BulkUploadService],
})
export class BulkUploadModule {}
