import { Module } from '@nestjs/common';
import { PaymentsModule } from '../payments/payments.module.js';
import { AdminPromotionsController, ListingPromotionsController } from './promotions.controller.js';
import { PromotionsService } from './promotions.service.js';

/** Doping ve vitrin satın alma (Faz 8e, ADR-0056). Gösterim arama modülünde. */
@Module({
  imports: [PaymentsModule],
  controllers: [ListingPromotionsController, AdminPromotionsController],
  providers: [PromotionsService],
})
export class PromotionsModule {}
