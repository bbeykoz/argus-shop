import { Module } from '@nestjs/common';
import { CatalogAdminController } from './catalog-admin.controller.js';
import { CatalogAdminService } from './catalog-admin.service.js';
import { CatalogImagesController } from './catalog-images.controller.js';
import { CatalogImagesService } from './catalog-images.service.js';
import { CatalogController } from './catalog.controller.js';
import { CatalogService } from './catalog.service.js';
import { CatalogSeeder } from './seed/catalog.seeder.js';

@Module({
  controllers: [CatalogController, CatalogAdminController, CatalogImagesController],
  providers: [CatalogService, CatalogAdminService, CatalogImagesService, CatalogSeeder],
  exports: [CatalogService, CatalogSeeder],
})
export class CatalogModule {}
