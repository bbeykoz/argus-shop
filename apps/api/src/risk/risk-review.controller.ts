import type { Market } from '@argus/types';
import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { RequireStaff } from '../staff/staff.guard.js';
import { RiskReviewService, type RiskQueueView } from './risk-review.service.js';

const marketOf = (value: string) => value.toUpperCase() as Market;
const VIEWS: readonly RiskQueueView[] = ['open', 'reviewed'];

/** Onayda not isteğe bağlı; retde gerekçe zorunlu (iç kayıt). */
export const riskApproveSchema = z.strictObject({
  note: z.string().trim().max(1000).optional(),
});
export const riskRejectSchema = z.strictObject({
  note: z.string().trim().min(20).max(1000),
});

/**
 * Dolandırıcılık incelemesi (Faz 7d, ADR-0047): risk görevlisi (RISK), yalnızca yetkili
 * olduğu market.
 */
@RequireStaff('RISK')
@Controller('v1/admin/:market/risk')
export class RiskReviewController {
  constructor(private readonly reviews: RiskReviewService) {}

  @Get()
  queue(@Param('market') market: string, @Query('view') view: unknown) {
    const selected = VIEWS.find((v) => v === view) ?? 'open';
    return this.reviews.queue(marketOf(market), selected);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  detail(
    @Param('market') market: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.reviews.detail(marketOf(market), id, user, meta);
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  approve(
    @Param('market') market: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
    @Body(new ZodBodyPipe(riskApproveSchema)) body: z.infer<typeof riskApproveSchema>,
  ) {
    return this.reviews.approve(marketOf(market), id, user, body, meta);
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  reject(
    @Param('market') market: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
    @Body(new ZodBodyPipe(riskRejectSchema)) body: z.infer<typeof riskRejectSchema>,
  ) {
    return this.reviews.reject(marketOf(market), id, user, body, meta);
  }
}
