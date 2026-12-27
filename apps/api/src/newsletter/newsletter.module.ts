import { Module } from '@nestjs/common';
import { CouponsModule } from '../coupons/coupons.module.js';
import { SearchModule } from '../search/search.module.js';
import { NewsletterContentService } from './newsletter-content.service.js';
import { NewsletterAdminController, NewsletterController } from './newsletter.controller.js';
import { NewsletterQueue } from './newsletter.queue.js';
import { NewsletterService } from './newsletter.service.js';

/** Haftalık bülten (rakip 3a, ADR-0122). */
@Module({
  imports: [CouponsModule, SearchModule],
  controllers: [NewsletterController, NewsletterAdminController],
  providers: [NewsletterContentService, NewsletterService, NewsletterQueue],
  exports: [NewsletterService],
})
export class NewsletterModule {}
