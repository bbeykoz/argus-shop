import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { RequireKycLevel } from '../kyc/require-kyc.guard.js';
import { VariantsService } from './variants.service.js';

const value = z.string().trim().min(1).max(100);
const stock = z.number().int().min(0);
const extraMinor = z.number().int().min(0).optional();
/** Sayı sınırları market ayarındadır; buradaki üst sınır yalnızca aşırı büyük isteği durdurur. */
export const variantsSchema = z.strictObject({
  items: z
    .array(z.strictObject({ size: value.optional(), color: value.optional(), stock, extraMinor }))
    .max(200),
  expected: z.record(z.uuid(), stock),
  photos: z.record(z.uuid(), value).optional(),
});

/** Ürünün beden ve renk seçenekleri (ADR-0138): yalnızca ilan sahibi. */
@Controller('v1/me/listings/:id/variants')
export class VariantsController {
  constructor(private readonly variants: VariantsService) {}

  @Get()
  editor(@CurrentUser() user: AuthUser, @Ctx() ctx: RequestContext, @Param('id') id: string) {
    return this.variants.editor(user, ctx.locale, id);
  }

  @Put()
  @RequireKycLevel(1)
  save(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(variantsSchema)) body: z.output<typeof variantsSchema>,
  ) {
    return this.variants.save(user, id, body);
  }
}
