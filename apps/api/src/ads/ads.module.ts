import { Module } from '@nestjs/common';
import { AdsAdminService } from './ads-admin.service.js';
import { AdsAdminController, AdsController } from './ads.controller.js';
import { AdsService } from './ads.service.js';

/** Reklam alanları (Faz 8g, ADR-0059): doğrudan kampanyaların sunumu, sayımı ve yönetimi. */
@Module({
  controllers: [AdsController, AdsAdminController],
  providers: [AdsService, AdsAdminService],
})
export class AdsModule {}
