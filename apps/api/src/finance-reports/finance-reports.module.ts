import { Module } from '@nestjs/common';
import { PaymentsModule } from '../payments/payments.module.js';
import { FinanceReportsController } from './finance-reports.controller.js';
import { FinanceReportsQueue } from './finance-reports.queue.js';
import { FinanceReportsService } from './finance-reports.service.js';

/** Finans raporları (Faz 8c, ADR-0054). */
@Module({
  imports: [PaymentsModule],
  controllers: [FinanceReportsController],
  providers: [FinanceReportsService, FinanceReportsQueue],
  exports: [FinanceReportsService],
})
export class FinanceReportsModule {}
