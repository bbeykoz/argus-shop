import { Module } from '@nestjs/common';
import { PaymentsModule } from '../payments/payments.module.js';
import { MyPenaltiesController, PenaltiesModerationController } from './penalties.controller.js';
import { PenaltiesService } from './penalties.service.js';

/** Yaptırım kararları ve itirazlar (Faz 7e, ADR-0048). Durum hesabı StandingModule'de. */
@Module({
  imports: [PaymentsModule],
  controllers: [MyPenaltiesController, PenaltiesModerationController],
  providers: [PenaltiesService],
  exports: [PenaltiesService],
})
export class PenaltiesModule {}
