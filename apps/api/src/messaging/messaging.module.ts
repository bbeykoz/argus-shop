import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ListingsModule } from '../listings/listings.module.js';
import { UsersModule } from '../users/users.module.js';
import { BlocksService } from './blocks.service.js';
import { ConversationsService } from './conversations.service.js';
import { MessageReportsService } from './message-reports.service.js';
import { MessagingFraudService } from './messaging-fraud.service.js';
import { MessagingGateway } from './messaging.gateway.js';
import {
  BlocksController,
  ConversationsController,
  OffersController,
} from './messaging.controller.js';
import { OffersService } from './offers.service.js';

/** Mesajlaşma: sohbet, ileti, teklif, engelleme, sohbet şikâyeti (Faz 4, ADR-0024). */
@Module({
  imports: [ListingsModule, UsersModule, AuthModule],
  controllers: [ConversationsController, OffersController, BlocksController],
  providers: [
    ConversationsService,
    OffersService,
    BlocksService,
    MessageReportsService,
    MessagingFraudService,
    MessagingGateway,
  ],
  exports: [ConversationsService, BlocksService],
})
export class MessagingModule {}
