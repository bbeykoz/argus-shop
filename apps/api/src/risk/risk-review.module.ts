import { Module } from '@nestjs/common';
import { PaymentsModule } from '../payments/payments.module.js';
import { RiskReviewController } from './risk-review.controller.js';
import { RiskReviewService } from './risk-review.service.js';

/** Risk görevlisinin inceleme kuyruğu (Faz 7d, ADR-0047). Skor hesabı `RiskModule` içinde. */
@Module({
  imports: [PaymentsModule],
  controllers: [RiskReviewController],
  providers: [RiskReviewService],
})
export class RiskReviewModule {}
