import { Module } from '@nestjs/common';
import { MessagingModule } from '../messaging/messaging.module.js';
import { ModerationModule } from '../moderation/moderation.module.js';
import {
  ListingQuestionsController,
  QuestionModerationController,
  QuestionsController,
} from './questions.controller.js';
import { QuestionsService } from './questions.service.js';

/** İlanda soru ve cevap (giydirme e3, ADR-0108). */
@Module({
  imports: [MessagingModule, ModerationModule],
  controllers: [ListingQuestionsController, QuestionsController, QuestionModerationController],
  providers: [QuestionsService],
})
export class QuestionsModule {}
