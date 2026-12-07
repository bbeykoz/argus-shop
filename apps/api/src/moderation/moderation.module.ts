import { Module } from '@nestjs/common';
import { ModerationRulesService } from './moderation-rules.service.js';
import { ModerationController } from './moderation.controller.js';
import { OcrService } from './ocr.service.js';

/** İçerik taraması (ADR-0014): kurallar, OCR. İlanlar ve (Faz 4) mesajlar kullanır. */
@Module({
  controllers: [ModerationController],
  providers: [ModerationRulesService, OcrService],
  exports: [ModerationRulesService, OcrService],
})
export class ModerationModule {}
