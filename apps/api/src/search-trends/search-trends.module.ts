import { Module } from '@nestjs/common';
import { ModerationModule } from '../moderation/moderation.module.js';
import { SearchTrendsController } from './search-trends.controller.js';
import { SearchTrendsService } from './search-trends.service.js';

/** Trend aramalar (ADR-0146). */
@Module({
  imports: [ModerationModule],
  controllers: [SearchTrendsController],
  providers: [SearchTrendsService],
})
export class SearchTrendsModule {}
