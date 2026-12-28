import type { Market } from '@argus/types';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, Public } from '../auth/decorators.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { RequireStaff } from '../staff/staff.guard.js';
import { AnalyticsTracker } from './analytics-tracker.service.js';
import { AnalyticsService } from './analytics.service.js';
import { SellerSummaryService } from './seller-summary.service.js';

const marketOf = (value: string) => value.toUpperCase() as Market;

export const listingViewSchema = z.strictObject({ listingId: z.uuid() });

/**
 * İlan görüntüleme bildirimi (ADR-0063): web ilan sayfasından, giriş gerektirmez. Ziyaretçi
 * bilgisi alınmaz; genel hız sınırı geçerlidir.
 */
@Public()
@Controller('v1/analytics')
export class AnalyticsController {
  constructor(private readonly tracker: AnalyticsTracker) {}

  @Post('listing-views')
  @HttpCode(HttpStatus.ACCEPTED)
  async listingView(
    @Ctx() ctx: RequestContext,
    @Body(new ZodBodyPipe(listingViewSchema)) body: z.output<typeof listingViewSchema>,
  ) {
    return { counted: await this.tracker.recordView(ctx.market, body.listingId) };
  }
}

/** Satıcının kendi özeti (ADR-0125). Mağaza çalışanına kapalı: satış tutarı sahibindir. */
@Controller('v1/me/seller-summary')
export class SellerSummaryController {
  constructor(private readonly summaries: SellerSummaryService) {}

  @Get()
  summary(@CurrentUser() user: AuthUser, @Query('days') days: unknown) {
    return this.summaries.summary(user, days);
  }
}

/** Analitik panosu (Faz 8k): FINANCE rolü (ADMIN her rolü kapsar), yetkili olduğu market. */
@RequireStaff('FINANCE')
@Controller('v1/admin/:market/analytics')
export class AnalyticsAdminController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get()
  overview(
    @Param('market') m: string,
    @Ctx() ctx: RequestContext,
    @Query('from') from: unknown,
    @Query('to') to: unknown,
    @Query('category') category: unknown,
  ) {
    return this.analytics.overview(marketOf(m), ctx.locale, { from, to, category });
  }
}
