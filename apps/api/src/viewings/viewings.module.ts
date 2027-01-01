import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { MessagingModule } from '../messaging/messaging.module.js';
import { ModerationModule } from '../moderation/moderation.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { ListingViewingsController, MyViewingsController } from './viewings.controller.js';
import { ViewingsQueue } from './viewings.queue.js';
import { ViewingsService } from './viewings.service.js';

/** Ev gezme randevusu (ADR-0149). */
@Module({
  imports: [CatalogModule, MessagingModule, ModerationModule, NotificationsModule],
  controllers: [ListingViewingsController, MyViewingsController],
  providers: [ViewingsService, ViewingsQueue],
})
export class ViewingsModule {}
