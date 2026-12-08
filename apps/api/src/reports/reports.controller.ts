import type { Market } from '@argus/types';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import type { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { AuthThrottle, CurrentUser } from '../auth/decorators.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { RequireStaff } from '../staff/staff.guard.js';
import { reportResolveSchema, reportSchema } from './reports.schemas.js';
import { ReportsService } from './reports.service.js';

const market = (value: string) => value.toUpperCase() as Market;
const page = (value: unknown) => {
  const number = typeof value === 'string' ? Number(value) : 0;
  return Number.isInteger(number) && number >= 0 && number < 1000 ? number : 0;
};

/** Kullanıcı şikâyeti (giriş gerekir; kötüye kullanıma karşı sıkı hız sınırı). */
@Controller('v1/listings/:id/reports')
export class ListingReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Post()
  @HttpCode(HttpStatus.NO_CONTENT)
  @AuthThrottle()
  async report(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(reportSchema)) body: z.output<typeof reportSchema>,
  ) {
    await this.reports.report(user, id, body);
  }
}

/** Şikâyet kuyruğu (arayüzü Faz 2f yönetim panelinde). */
@RequireStaff('MODERATOR')
@Controller('v1/admin/:market/reports')
export class ReportsModerationController {
  constructor(private readonly reports: ReportsService) {}

  @Get()
  queue(@Param('market') m: string, @Query('page') p: unknown) {
    return this.reports.queue(market(m), page(p));
  }

  @Get('listings/:listingId')
  forListing(@Param('market') m: string, @Param('listingId') listingId: string) {
    return this.reports.forListing(market(m), listingId);
  }

  @Post('listings/:listingId/resolve')
  @HttpCode(HttpStatus.OK)
  resolve(
    @Param('market') m: string,
    @Param('listingId') listingId: string,
    @Body(new ZodBodyPipe(reportResolveSchema)) body: z.output<typeof reportResolveSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.reports.resolve(market(m), listingId, body.decision, user, meta);
  }
}
