import { Module } from '@nestjs/common';
import { ListingsModule } from '../listings/listings.module.js';
import { ListingReportsController, ReportsModerationController } from './reports.controller.js';
import { ReportsService } from './reports.service.js';

@Module({
  imports: [ListingsModule],
  controllers: [ListingReportsController, ReportsModerationController],
  providers: [ReportsService],
})
export class ReportsModule {}
