import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { ListingsModule } from '../listings/listings.module.js';
import { MessagingModule } from '../messaging/messaging.module.js';
import { ModerationModule } from '../moderation/moderation.module.js';
import { PlacesModule } from '../places/places.module.js';
import { BuyRequestModerationService } from './buy-request-moderation.service.js';
import {
  BuyRequestModerationController,
  BuyRequestsController,
  MyBuyRequestsController,
} from './buy-requests.controller.js';
import { BuyRequestsService } from './buy-requests.service.js';

/** Alım ilanları (rakip farkı 6, ADR-0134). */
@Module({
  imports: [CatalogModule, ListingsModule, MessagingModule, ModerationModule, PlacesModule],
  controllers: [BuyRequestsController, MyBuyRequestsController, BuyRequestModerationController],
  providers: [BuyRequestsService, BuyRequestModerationService],
})
export class BuyRequestsModule {}
