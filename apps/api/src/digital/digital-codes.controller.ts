import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { RequireKycLevel } from '../kyc/require-kyc.guard.js';
import { DigitalCodesService } from './digital-codes.service.js';
import { DigitalDeliveryService, PROOF_CONTENT_TYPES } from './digital-delivery.service.js';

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

const stockSchema = z.strictObject({ stock: z.number().int().min(0) });
const proofUploadSchema = z.strictObject({
  contentType: z.enum(PROOF_CONTENT_TYPES),
  size: z.number().int().positive(),
});
const deliverySchema = z.strictObject({
  /** Oyun içi işlem kaydı, teslim edilen karakter vb.; alıcıya gösterilir. */
  note: z.string().trim().min(2).max(1000),
  proofKeys: z.array(z.string().max(200)).max(10).default([]),
});

/** Elle teslimli dijital ilanın stoku (Faz 6c, ADR-0039): yalnızca ilan sahibi. */
@Controller('v1/me/listings/:id/stock')
export class DigitalStockController {
  constructor(private readonly delivery: DigitalDeliveryService) {}

  @Put()
  @RequireKycLevel(1)
  set(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(stockSchema)) body: z.output<typeof stockSchema>,
  ) {
    return this.delivery.setStock(user, id, body.stock);
  }
}

/**
 * Dijital siparişin teslimi: alıcının kodları (6b, her gösterim kaydedilir), elle teslimde
 * satıcının notu ve ekran görüntüleri (6c).
 */
@Controller('v1/orders/:id')
export class DigitalOrdersController {
  constructor(
    private readonly codes: DigitalCodesService,
    private readonly delivery: DigitalDeliveryService,
  ) {}

  @Get('codes')
  @Header('Cache-Control', 'no-store')
  reveal(@CurrentUser() user: AuthUser, @Meta() meta: RequestMeta, @Param('id') id: string) {
    return this.codes.reveal(user, id, meta);
  }

  @Get('delivery')
  @Header('Cache-Control', 'no-store')
  details(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.delivery.details(user, id);
  }

  @Post('delivery/proofs')
  @HttpCode(HttpStatus.OK)
  proofUpload(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(proofUploadSchema)) body: z.output<typeof proofUploadSchema>,
  ) {
    return this.delivery.createProofUpload(user, id, body.contentType, body.size);
  }

  @Post('delivery')
  @HttpCode(HttpStatus.OK)
  deliver(
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(deliverySchema)) body: z.output<typeof deliverySchema>,
  ) {
    return this.delivery.deliver(user, id, body, meta);
  }
}
