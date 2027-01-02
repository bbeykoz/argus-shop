import { Module } from '@nestjs/common';
import { FaqAdminController, FaqController } from './faq.controller.js';
import { FaqService } from './faq.service.js';

/** Sık sorulan sorular: site listesi ve panelden yönetimi (ADR-0153). */
@Module({
  controllers: [FaqController, FaqAdminController],
  providers: [FaqService],
})
export class FaqModule {}
