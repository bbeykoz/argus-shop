import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { AnalyticsRollupService } from './analytics-rollup.service.js';
import { AnalyticsTracker } from './analytics-tracker.service.js';
import {
  AnalyticsAdminController,
  AnalyticsController,
  SellerSummaryController,
} from './analytics.controller.js';
import { AnalyticsQueue } from './analytics.queue.js';
import { AnalyticsService } from './analytics.service.js';
import { SellerSummaryService } from './seller-summary.service.js';

/** Analitik panosu (Faz 8k, ADR-0063): çerezsiz sayım, saatlik özet ve yönetim panosu. */
@Module({
  imports: [CatalogModule],
  controllers: [AnalyticsController, SellerSummaryController, AnalyticsAdminController],
  providers: [
    AnalyticsTracker,
    AnalyticsRollupService,
    AnalyticsService,
    SellerSummaryService,
    AnalyticsQueue,
  ],
  exports: [AnalyticsTracker],
})
export class AnalyticsModule {}
