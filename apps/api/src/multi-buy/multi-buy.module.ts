import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { StoresModule } from '../stores/stores.module.js';
import { MultiBuyController, MyMultiBuyController } from './multi-buy.controller.js';
import { MultiBuyService } from './multi-buy.service.js';

/** Çoklu alım indirimi: "3 al 2 öde", "3 ve üstü %15" (ADR-0144). */
@Module({
  imports: [CatalogModule, StoresModule],
  controllers: [MultiBuyController, MyMultiBuyController],
  providers: [MultiBuyService],
  exports: [MultiBuyService],
})
export class MultiBuyModule {}
