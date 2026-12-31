import { Module } from '@nestjs/common';
import { ModerationModule } from '../moderation/moderation.module.js';
import { ReviewPhotosService } from './review-photos.service.js';
import { ReviewStatsService } from './review-stats.service.js';
import {
  OrderReviewController,
  ReviewModerationController,
  ReviewsController,
  SellerReviewsController,
} from './reviews.controller.js';
import { ReviewsService } from './reviews.service.js';

/** Puan ve yorumlar (Faz 8i, ADR-0061). İstatistik servisi profil ve güven puanı için dışa açık. */
@Module({
  imports: [ModerationModule],
  controllers: [
    OrderReviewController,
    ReviewsController,
    SellerReviewsController,
    ReviewModerationController,
  ],
  providers: [ReviewsService, ReviewPhotosService, ReviewStatsService],
  exports: [ReviewStatsService],
})
export class ReviewsModule {}
