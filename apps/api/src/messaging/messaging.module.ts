import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ModerationModule } from '../moderation/moderation.module.js';
import { ListingsModule } from '../listings/listings.module.js';
import { UsersModule } from '../users/users.module.js';
import { BlocksService } from './blocks.service.js';
import { ConversationsService } from './conversations.service.js';
import { MessageReportsService } from './message-reports.service.js';
import { MessagePhotosService } from './message-photos.service.js';
import { MessagingFraudService } from './messaging-fraud.service.js';
import { MessagingNotifier } from './messaging-notifier.service.js';
import { MessagingGateway } from './messaging.gateway.js';
import {
  BlocksController,
  ConversationsController,
  MessageReportsModerationController,
  OffersController,
} from './messaging.controller.js';
import { OffersService } from './offers.service.js';

/** Mesajlaşma: sohbet, ileti, teklif, engelleme, sohbet şikâyeti (Faz 4, ADR-0024). */
@Module({
  imports: [ListingsModule, UsersModule, AuthModule, ModerationModule],
  controllers: [
    ConversationsController,
    OffersController,
    BlocksController,
    MessageReportsModerationController,
  ],
  providers: [
    ConversationsService,
    OffersService,
    BlocksService,
    MessageReportsService,
    MessagingFraudService,
    MessagingGateway,
    MessagePhotosService,
    MessagingNotifier,
  ],
  exports: [ConversationsService, BlocksService, MessagingFraudService],
})
export class MessagingModule {}
