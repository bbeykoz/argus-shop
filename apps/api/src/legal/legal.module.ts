import { Module } from '@nestjs/common';
import {
  LegalAdminController,
  LegalConsentController,
  LegalController,
} from './legal.controller.js';
import { LegalSeeder } from './legal-seed.js';
import { LegalService } from './legal.service.js';

/** Yasal metinler, sürüm yayımı ve yeniden onay (Faz 9a, ADR-0066). */
@Module({
  controllers: [LegalController, LegalConsentController, LegalAdminController],
  providers: [LegalService, LegalSeeder],
  exports: [LegalService, LegalSeeder],
})
export class LegalModule {}
