import { Module } from '@nestjs/common';
import { PaymentsModule } from '../payments/payments.module.js';
import { FinanceDashboardService } from './finance-dashboard.service.js';
import { FinanceOpsService } from './finance-ops.service.js';
import { FinanceController } from './finance.controller.js';

/** Finans ekranları (Faz 8b, ADR-0053): pano, çekim onayı, kuruluş komutları, mutabakat. */
@Module({
  imports: [PaymentsModule],
  controllers: [FinanceController],
  providers: [FinanceDashboardService, FinanceOpsService],
})
export class FinanceModule {}
