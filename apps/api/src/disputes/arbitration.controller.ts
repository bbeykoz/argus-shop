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
import { ArbitrationService, type ArbitrationQueueView } from './arbitration.service.js';

const marketOf = (value: string) => value.toUpperCase() as Market;
const VIEWS: readonly ArbitrationQueueView[] = ['open', 'mine', 'decided'];

/** Hakem kararı: gerekçe zorunlu; kısmi iadede tutar (alt birim). */
export const decisionSchema = z
  .strictObject({
    outcome: z.enum(['FULL_REFUND', 'PARTIAL_REFUND', 'SELLER_FAVOR']),
    refundMinor: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional(),
    sendBack: z.boolean().default(false),
    reason: z.string().trim().min(20).max(2000),
  })
  .refine((v) => (v.outcome === 'PARTIAL_REFUND') === (v.refundMinor !== undefined), {
    path: ['refundMinor'],
    message: 'required',
  });

/**
 * Hakem paneli (Faz 7c, ADR-0046): hakem (ARBITER), yalnızca yetkili olduğu market. Karar ve
 * bırakma uyuşmazlığı üstlenen hakeme açıktır.
 */
@RequireStaff('ARBITER')
@Controller('v1/admin/:market/disputes')
export class ArbitrationController {
  constructor(private readonly arbitration: ArbitrationService) {}

  @Get()
  queue(
    @Param('market') market: string,
    @Query('view') view: unknown,
    @CurrentUser() user: AuthUser,
  ) {
    const selected = VIEWS.find((v) => v === view) ?? 'open';
    return this.arbitration.queue(marketOf(market), user, selected);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  detail(
    @Param('market') market: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.arbitration.detail(marketOf(market), id, user, meta);
  }

  @Post(':id/claim')
  @HttpCode(HttpStatus.OK)
  claim(
    @Param('market') market: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.arbitration.claim(marketOf(market), id, user, meta);
  }

  @Post(':id/release')
  @HttpCode(HttpStatus.OK)
  release(
    @Param('market') market: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.arbitration.release(marketOf(market), id, user, meta);
  }

  @Post(':id/decision')
  @HttpCode(HttpStatus.OK)
  decide(
    @Param('market') market: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(decisionSchema)) body: z.output<typeof decisionSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.arbitration.decide(
      marketOf(market),
      id,
      {
        outcome: body.outcome,
        sendBack: body.sendBack,
        reason: body.reason,
        ...(body.refundMinor === undefined ? {} : { refundMinor: BigInt(body.refundMinor) }),
      },
      user,
      meta,
    );
  }
}
