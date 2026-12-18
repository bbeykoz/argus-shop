import { DSA_NOTICE_REASONS } from '@argus/config';
import type { Market } from '@argus/types';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { AuthThrottle, CurrentUser, Public } from '../auth/decorators.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { REJECT_CODES } from '../listings/listings.service.js';
import { penaltyApplySchema } from '../penalties/penalties.controller.js';
import { RequireStaff } from '../staff/staff.guard.js';
import { DsaService } from './dsa.service.js';

const marketOf = (value: string) => value.toUpperCase() as Market;
const page = (value: unknown) => {
  const number = typeof value === 'string' ? Number(value) : 0;
  return Number.isInteger(number) && number >= 0 && number < 1000 ? number : 0;
};

/**
 * DSA md. 16/2: içerik, gerekçeli açıklama, bildirenin adı ve e-postası (çocuk güvenliği
 * bildiriminde ad isteğe bağlı) ve iyi niyet beyanı.
 */
export const dsaNoticeSchema = z
  .strictObject({
    listingId: z.uuid(),
    reason: z.enum(DSA_NOTICE_REASONS),
    explanation: z.string().trim().min(30).max(5000),
    name: z.string().trim().min(2).max(100).optional(),
    email: z.email().max(254),
    goodFaith: z.literal(true),
  })
  .refine((n) => n.reason === 'CHILD_SAFETY' || n.name !== undefined, {
    path: ['name'],
    message: 'required',
  });

export const dsaConfirmSchema = z.strictObject({ token: z.string().min(10).max(200) });

/** Kararla birlikte satıcıya isteğe bağlı yaptırım (ADR-0065): ilan kararın konusudur. */
export const dsaPenaltySchema = penaltyApplySchema.omit({ listingId: true });

export const dsaResolveSchema = z
  .strictObject({
    decision: z.enum(['CONTENT_REMOVED', 'NO_ACTION']),
    note: z.string().trim().min(20).max(2000),
    rejectCode: z.enum(REJECT_CODES).optional(),
    penalty: dsaPenaltySchema.optional(),
  })
  .refine((r) => r.decision !== 'CONTENT_REMOVED' || r.rejectCode !== undefined, {
    path: ['rejectCode'],
    message: 'required',
  })
  .refine((r) => r.decision === 'CONTENT_REMOVED' || r.penalty === undefined, {
    path: ['penalty'],
    message: 'unexpected',
  });

/** Giriş gerektirmez; IP başına sıkı hız sınırı (`auth` throttler'ı). */
@Public()
@AuthThrottle()
@Controller('v1/dsa/notices')
export class DsaNoticesController {
  constructor(private readonly dsa: DsaService) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  async submit(
    @Ctx() ctx: RequestContext,
    @Body(new ZodBodyPipe(dsaNoticeSchema)) body: z.output<typeof dsaNoticeSchema>,
    @Meta() meta: RequestMeta,
  ) {
    await this.dsa.submit(ctx, body, meta);
  }

  @Post('confirm')
  @HttpCode(HttpStatus.NO_CONTENT)
  async confirm(
    @Body(new ZodBodyPipe(dsaConfirmSchema)) body: z.output<typeof dsaConfirmSchema>,
    @Meta() meta: RequestMeta,
  ) {
    await this.dsa.confirm(body.token, meta);
  }
}

/** DSA bildirim kuyruğu (Faz 7e): moderatör, yalnızca yetkili olduğu market. */
@RequireStaff('MODERATOR')
@Controller('v1/admin/:market/dsa-notices')
export class DsaModerationController {
  constructor(private readonly dsa: DsaService) {}

  @Get()
  queue(@Param('market') m: string, @Query('page') p: unknown) {
    return this.dsa.queue(marketOf(m), page(p));
  }

  @Get(':id')
  detail(@Param('market') m: string, @Param('id') id: string) {
    return this.dsa.detail(marketOf(m), id);
  }

  @Post(':id/resolve')
  @HttpCode(HttpStatus.NO_CONTENT)
  async resolve(
    @Param('market') m: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(dsaResolveSchema)) body: z.output<typeof dsaResolveSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    await this.dsa.resolve(marketOf(m), id, body, user, meta);
  }
}
