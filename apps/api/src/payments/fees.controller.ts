import type { Market } from '@argus/types';
import { Body, Controller, Delete, Get, Param, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, Public } from '../auth/decorators.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { RequireStaff } from '../staff/staff.guard.js';
import { FeesService, feeRulePatchSchema } from './fees.service.js';

const marketOf = (value: string) => value.toUpperCase() as Market;
const categoryKey = z.string().trim().min(1).max(100).nullable();
const saveSchema = z.strictObject({
  categoryKey,
  mediated: z.boolean(),
  rule: feeRulePatchSchema,
});

/** Herkese açık ücret tablosu: ilan sihirbazının kazanç önizlemesi ödeme sayfasıyla aynı hesap. */
@Public()
@Controller('v1/fees')
export class FeesController {
  constructor(private readonly fees: FeesService) {}

  @Get()
  table(@Ctx() ctx: RequestContext) {
    return this.fees.table(ctx.market);
  }
}

/** Komisyon ve hizmet bedeli istisnaları (Faz 6f, ADR-0042): yalnızca ADMIN, denetim kayıtlı. */
@RequireStaff('ADMIN')
@Controller('v1/admin/:market/fees')
export class FeesAdminController {
  constructor(private readonly fees: FeesService) {}

  @Get()
  view(@Param('market') market: string) {
    return this.fees.adminView(marketOf(market));
  }

  @Put()
  save(
    @Param('market') market: string,
    @Body(new ZodBodyPipe(saveSchema)) body: z.output<typeof saveSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.fees.save(marketOf(market), user, body, meta);
  }

  /** `categoryKey` boşsa marketin genel kuralı. */
  @Delete()
  remove(
    @Param('market') market: string,
    @Query('categoryKey') key: unknown,
    @Query('mediated') mediated: unknown,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.fees.remove(
      marketOf(market),
      user,
      {
        categoryKey: typeof key === 'string' && key.length > 0 ? key : null,
        mediated: mediated === 'true',
      },
      meta,
    );
  }
}
