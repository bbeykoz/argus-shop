import { PARCEL_SIZES } from '@argus/config';
import { Controller, Get, HttpCode, HttpStatus, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators.js';
import { AppException } from '../common/app.exception.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { RequireKycLevel } from '../kyc/require-kyc.guard.js';
import { Restrictable } from '../penalties/account-standing.guard.js';
import { readBody } from '../photo-search/read-body.js';
import { BulkUploadService } from './bulk-upload.service.js';

export const BULK_MAX_BYTES = 2 * 1024 * 1024;

/** Gövde dosyanın kendisidir; sınırı aşan okunmaz. */
export async function uploadedTable(request: Request): Promise<Uint8Array> {
  const tooLarge = Number(request.headers['content-length'] ?? 0) > BULK_MAX_BYTES;
  const file = tooLarge ? null : await readBody(request, BULK_MAX_BYTES);
  if (file) return file;
  throw new AppException('listing.errors.bulkTooLarge', HttpStatus.PAYLOAD_TOO_LARGE, {
    values: { max: BULK_MAX_BYTES / (1024 * 1024) },
  });
}

const templateSchema = z.object({ category: z.uuid() });
const targetSchema = z.object({
  category: z.uuid(),
  place: z.uuid(),
  parcel: z.enum(PARCEL_SIZES),
  payer: z.enum(['BUYER', 'SELLER']),
  commit: z.enum(['0', '1']).default('0'),
});

/** Excel veya CSV ile toplu ürün yükleme (ADR-0139): etkin mağaza sahibi. Gövde dosyanın kendisi. */
@Controller('v1/me/bulk-upload')
export class BulkUploadController {
  constructor(private readonly uploads: BulkUploadService) {}

  @Get('template')
  template(
    @CurrentUser() user: AuthUser,
    @Ctx() ctx: RequestContext,
    @Query(new ZodBodyPipe(templateSchema)) query: z.output<typeof templateSchema>,
  ) {
    return this.uploads.template(user, ctx.locale, query.category);
  }

  @Restrictable()
  @Post()
  @HttpCode(HttpStatus.OK)
  @RequireKycLevel(1)
  async run(
    @CurrentUser() user: AuthUser,
    @Ctx() ctx: RequestContext,
    @Query(new ZodBodyPipe(targetSchema)) query: z.output<typeof targetSchema>,
    @Req() request: Request,
  ) {
    const file = await uploadedTable(request);
    return this.uploads.run(
      user,
      ctx.locale,
      {
        categoryId: query.category,
        placeId: query.place,
        parcelSize: query.parcel,
        shippingPayer: query.payer,
        commit: query.commit === '1',
      },
      file,
    );
  }
}
