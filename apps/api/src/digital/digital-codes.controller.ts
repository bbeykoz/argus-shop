import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { RequireKycLevel } from '../kyc/require-kyc.guard.js';
import { DigitalCodesService } from './digital-codes.service.js';

/**
 * Satır başına bir kod veya CSV. JSON gövde sınırı (100 KB) içinde kalsın diye metin en çok
 * 90.000 karakter; büyük listeler birkaç yüklemeye bölünür.
 */
const uploadSchema = z.strictObject({ text: z.string().min(1).max(90_000) });

/** Satıcının dijital kodları (Faz 6a, ADR-0037): yalnızca ilan sahibi. */
@Controller('v1/me/listings/:id/codes')
export class DigitalCodesController {
  constructor(private readonly codes: DigitalCodesService) {}

  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Query('status') status: unknown,
    @Query('cursor') cursor: unknown,
  ) {
    return this.codes.list(user, id, status, cursor);
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  @RequireKycLevel(1)
  upload(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(uploadSchema)) body: z.output<typeof uploadSchema>,
  ) {
    return this.codes.upload(user, id, body.text);
  }

  @Delete(':codeId')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string, @Param('codeId') codeId: string) {
    return this.codes.remove(user, id, codeId);
  }
}
