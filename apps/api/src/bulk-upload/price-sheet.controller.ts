import { Controller, Get, HttpCode, HttpStatus, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { RequireKycLevel } from '../kyc/require-kyc.guard.js';
import { Restrictable } from '../penalties/account-standing.guard.js';
import { uploadedTable } from './bulk-upload.controller.js';
import { PRICE_SCOPES, PriceSheetService } from './price-sheet.service.js';

const sheetSchema = z.object({
  scope: z.enum(PRICE_SCOPES).default('all'),
  /** Önceki dosyanın son ilan numarası. */
  after: z.coerce.number().int().min(0).max(2_147_483_647).default(0),
});
const applySchema = z.object({
  commit: z.enum(['0', '1']).default('0'),
  /** Büyük fiyat değişiklikleri de uygulansın. */
  large: z.enum(['0', '1']).default('0'),
});

/** Excel ile toplu fiyat ve stok güncelleme (ADR-0151): etkin mağaza sahibi. */
@Controller('v1/me/price-sheet')
export class PriceSheetController {
  constructor(private readonly sheets: PriceSheetService) {}

  @Get()
  download(
    @CurrentUser() user: AuthUser,
    @Ctx() ctx: RequestContext,
    @Query(new ZodBodyPipe(sheetSchema)) query: z.output<typeof sheetSchema>,
  ) {
    return this.sheets.download(user, ctx.locale, query);
  }

  @Restrictable()
  @Post()
  @HttpCode(HttpStatus.OK)
  @RequireKycLevel(1)
  async run(
    @CurrentUser() user: AuthUser,
    @Ctx() ctx: RequestContext,
    @Query(new ZodBodyPipe(applySchema)) query: z.output<typeof applySchema>,
    @Req() request: Request,
  ) {
    const file = await uploadedTable(request);
    return this.sheets.run(user, ctx.locale, file, {
      commit: query.commit === '1',
      large: query.large === '1',
    });
  }
}
