import { PHISHING_STATUSES, type PhishingStatus } from '@argus/config';
import type { Market } from '@argus/types';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { AuthThrottle, CurrentUser, Public } from '../auth/decorators.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { RequireStaff } from '../staff/staff.guard.js';
import { PhishingService } from './phishing.service.js';

const marketOf = (value: string) => value.toUpperCase() as Market;
const page = (value: unknown) => {
  const number = typeof value === 'string' ? Number(value) : 0;
  return Number.isInteger(number) && number >= 0 && number < 1000 ? number : 0;
};
const statusOf = (value: unknown): PhishingStatus =>
  PHISHING_STATUSES.includes(value as PhishingStatus) ? (value as PhishingStatus) : 'NEW';

export const phishingReportSchema = z.strictObject({
  url: z.string().trim().min(4).max(2048),
  note: z.string().trim().min(1).max(1000).optional(),
});

export const phishingAddSchema = z.strictObject({
  domain: z.string().trim().min(4).max(2048),
  note: z.string().trim().min(10).max(2000),
  confirm: z.boolean().default(false),
});

export const phishingDecideSchema = z.strictObject({
  decision: z.enum(['CONFIRMED', 'DISMISSED']),
  note: z.string().trim().min(10).max(2000),
});

export const phishingTakedownSchema = z.strictObject({
  status: z.enum(['REQUESTED', 'DONE']),
  note: z.string().trim().min(5).max(2000),
});

/** Güvenli alışveriş (Faz 7f, ADR-0049): giriş gerektirmez. */
@Public()
@Controller('v1/safety')
export class SafetyController {
  constructor(private readonly phishing: PhishingService) {}

  @Get('official-domains')
  officialDomains(@Ctx() ctx: RequestContext) {
    return this.phishing.officialDomains(ctx.market);
  }

  /** Dış bağlantı sayfasının denetimi: platform, bilinen sahte site veya bilinmeyen. */
  @Get('link-check')
  checkLink(@Query('url') url: unknown) {
    return this.phishing.checkLink(typeof url === 'string' ? url.slice(0, 2048) : '');
  }

  /** IP başına sıkı hız sınırı (`auth` throttler'ı) ve market ayarındaki günlük sınır. */
  @Post('phishing-reports')
  @HttpCode(HttpStatus.ACCEPTED)
  @AuthThrottle()
  async report(
    @Ctx() ctx: RequestContext,
    @Body(new ZodBodyPipe(phishingReportSchema)) body: z.output<typeof phishingReportSchema>,
    @Meta() meta: RequestMeta,
  ) {
    await this.phishing.report(ctx, body, meta);
  }
}

/** Şüpheli alan adı kuyruğu (Faz 7f): risk görevlisi, yalnızca yetkili olduğu market. */
@RequireStaff('RISK')
@Controller('v1/admin/:market/phishing-domains')
export class PhishingAdminController {
  constructor(private readonly phishing: PhishingService) {}

  @Get()
  queue(@Param('market') m: string, @Query('status') s: unknown, @Query('page') p: unknown) {
    return this.phishing.queue(marketOf(m), statusOf(s), page(p));
  }

  @Post()
  add(
    @Param('market') m: string,
    @Body(new ZodBodyPipe(phishingAddSchema)) body: z.output<typeof phishingAddSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.phishing.add(marketOf(m), body, user, meta);
  }

  @Get(':id')
  detail(@Param('market') m: string, @Param('id') id: string) {
    return this.phishing.detail(marketOf(m), id);
  }

  @Post(':id/decide')
  @HttpCode(HttpStatus.NO_CONTENT)
  async decide(
    @Param('market') m: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(phishingDecideSchema)) body: z.output<typeof phishingDecideSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    await this.phishing.decide(marketOf(m), id, body, user, meta);
  }

  @Post(':id/takedown')
  @HttpCode(HttpStatus.NO_CONTENT)
  async takedown(
    @Param('market') m: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(phishingTakedownSchema)) body: z.output<typeof phishingTakedownSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    await this.phishing.takedown(marketOf(m), id, body, user, meta);
  }
}
