import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { VariantsController } from './variants.controller.js';
import { VariantsService } from './variants.service.js';

/** Mağaza ürününün beden ve renk seçenekleri (ADR-0138). */
@Module({
  imports: [CatalogModule],
  controllers: [VariantsController],
  providers: [VariantsService],
  exports: [VariantsService],
})
export class VariantsModule {}
