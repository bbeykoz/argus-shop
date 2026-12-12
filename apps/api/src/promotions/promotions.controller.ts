import { PROMOTION_KINDS } from '@argus/config';
import type { Market } from '@argus/types';
import {
  Body,
  Controller,
  Get,
  Headers,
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
import { Ctx, type RequestContext } from '../context/request-context.js';
import { Restrictable } from '../penalties/account-standing.guard.js';
import { RequireStaff } from '../staff/staff.guard.js';
import { PromotionsService } from './promotions.service.js';

export const promotionPurchaseSchema = z.strictObject({
  items: z
    .array(
      z.strictObject({
        kind: z.enum(PROMOTION_KINDS),
        days: z.number().int().min(1).max(365),
      }),
    )
    .min(1)
    .max(PROMOTION_KINDS.length),
  method: z.enum(['CARD', 'WALLET', 'CREDIT']),
});

const marketOf = (value: string) => value.toUpperCase() as Market;
const pageOf = (value: unknown) => {
  const number = typeof value === 'string' ? Number(value) : 0;
  return Number.isInteger(number) && number >= 0 && number < 1000 ? number : 0;
};
const STATUSES = ['PENDING', 'PAID', 'FAILED'] as const;
const statusOf = (value: unknown) => STATUSES.find((s) => s === value);
const periodOf = (value: unknown) =>
  typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value) ? value : undefined;

/** Satıcının ilanını öne çıkarması (Faz 8e, ADR-0056). Kısıtlı hesap doping alamaz. */
@Controller('v1/me/listings/:id/promotions')
export class ListingPromotionsController {
  constructor(private readonly promotions: PromotionsService) {}

  @Get()
  options(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.promotions.options(user, id);
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  @Restrictable()
  purchase(
    @CurrentUser() user: AuthUser,
    @Ctx() ctx: RequestContext,
    @Meta() meta: RequestMeta,
    @Param('id') id: string,
    @Headers('idempotency-key') key: string | undefined,
    @Body(new ZodBodyPipe(promotionPurchaseSchema)) body: z.output<typeof promotionPurchaseSchema>,
  ) {
    return this.promotions.purchase(user, id, key, body, { locale: ctx.locale, ip: meta.ip });
  }
}

/** Finans ekibinin doping satışları ekranı. */
@RequireStaff('FINANCE')
@Controller('v1/admin/:market/promotions')
export class AdminPromotionsController {
  constructor(private readonly promotions: PromotionsService) {}

  @Get()
  list(
    @Param('market') market: string,
    @Query('status') status: unknown,
    @Query('period') period: unknown,
    @Query('page') page: unknown,
  ) {
    const filter = statusOf(status);
    const month = periodOf(period);
    return this.promotions.list(marketOf(market), {
      ...(filter ? { status: filter } : {}),
      ...(month ? { period: month } : {}),
      page: pageOf(page),
    });
  }
}
