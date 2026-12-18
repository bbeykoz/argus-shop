import type { Market } from '@argus/types';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { RequireStaff } from '../staff/staff.guard.js';
import { TransparencyService } from './transparency.service.js';

const marketOf = (value: string) => value.toUpperCase() as Market;
const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const dayOf = (value: unknown) => (isoDay.safeParse(value).success ? (value as string) : undefined);

export const transparencyExportSchema = z.strictObject({
  from: isoDay.optional(),
  to: isoDay.optional(),
  locale: z.string().max(5),
});

/**
 * DSA şeffaflık raporu (Faz 8m, ADR-0065): moderatör ve yönetici, yalnızca yetkili olduğu
 * market. Dönem verilmezse içinde bulunulan yarıyıl.
 */
@RequireStaff('MODERATOR')
@Controller('v1/admin/:market/transparency')
export class TransparencyController {
  constructor(private readonly transparency: TransparencyService) {}

  @Get()
  report(@Param('market') market: string, @Query('from') from: unknown, @Query('to') to: unknown) {
    return this.transparency.report(marketOf(market), { from: dayOf(from), to: dayOf(to) });
  }

  @Post('export')
  @HttpCode(HttpStatus.OK)
  export(
    @Param('market') market: string,
    @Body(new ZodBodyPipe(transparencyExportSchema))
    body: z.output<typeof transparencyExportSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.transparency.export(marketOf(market), body, user, meta);
  }
}
