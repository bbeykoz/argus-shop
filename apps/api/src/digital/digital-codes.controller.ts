import { MESSAGE_MAX } from '@argus/types';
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
import { AccountTransferService } from './account-transfer.service.js';
import { DigitalCodesService } from './digital-codes.service.js';
import { DigitalDeliveryService, PROOF_CONTENT_TYPES } from './digital-delivery.service.js';
import { AllowSuspended } from '../penalties/account-standing.guard.js';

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

/** `expected`: satıcının formda gördüğü stok (hiç girilmemişse null). */
const stockSchema = z.strictObject({
  stock: z.number().int().min(0),
  expected: z.number().int().min(0).nullable().optional(),
});
const proofUploadSchema = z.strictObject({
  contentType: z.enum(PROOF_CONTENT_TYPES),
  size: z.number().int().positive(),
});
const deliverySchema = z.strictObject({
  /** Oyun içi işlem kaydı, teslim edilen karakter vb.; alıcıya gösterilir. */
  note: z.string().trim().min(2).max(1000),
  proofKeys: z.array(z.string().max(200)).max(10).default([]),
});

const field = (max: number) => z.string().trim().min(1).max(max);
/** Sohbet iletisi (normalleştirilmiş uzunluk serviste denetlenir). */
export const chatSchema = z.strictObject({
  text: z
    .string()
    .min(1)
    .max(MESSAGE_MAX * 2),
});
const accountSchema = z.strictObject({
  login: field(200),
  password: field(200),
  email: field(200).optional(),
  emailPassword: field(200).optional(),
  notes: field(2000).optional(),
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
    return this.delivery.setStock(user, id, body.stock, body.expected);
  }
}

/**
 * Dijital siparişin teslimi: alıcının kodları (6b, her gösterim kaydedilir), elle teslimde
 * satıcının notu ve ekran görüntüleri (6c).
 */
@AllowSuspended()
@Controller('v1/orders/:id')
export class DigitalOrdersController {
  constructor(
    private readonly codes: DigitalCodesService,
    private readonly delivery: DigitalDeliveryService,
    private readonly accounts: AccountTransferService,
  ) {}

  /** Hesap devri (6d): satıcı bilgileri iletir, alıcı görür (her gösterim kaydedilir). */
  @Post('account')
  @HttpCode(HttpStatus.OK)
  deliverAccount(
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(accountSchema)) body: z.output<typeof accountSchema>,
  ) {
    return this.accounts.deliver(user, id, body, meta);
  }

  @Get('account')
  @Header('Cache-Control', 'no-store')
  account(@CurrentUser() user: AuthUser, @Meta() meta: RequestMeta, @Param('id') id: string) {
    return this.accounts.reveal(user, id, meta);
  }

  /** Aracılı devrin üçlü sohbeti (6e): alıcı, satıcı ve destek görevlisi. */
  @Get('chat')
  @Header('Cache-Control', 'no-store')
  chat(@CurrentUser() user: AuthUser, @Param('id') id: string, @Query('before') before: unknown) {
    return this.accounts.messages(user, id, typeof before === 'string' ? before : undefined);
  }

  @Post('chat')
  @HttpCode(HttpStatus.CREATED)
  send(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(chatSchema)) body: z.output<typeof chatSchema>,
  ) {
    return this.accounts.send(user, id, body.text);
  }

  @Post('account/checklist')
  @HttpCode(HttpStatus.OK)
  checklist(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.accounts.confirmChecklist(user, id);
  }

  /** Bekleme süresinde hesabın geri alındığı bildirimi: satıcının kazancı bırakılmaz. */
  @Post('account/recovery')
  @HttpCode(HttpStatus.OK)
  recovery(@CurrentUser() user: AuthUser, @Meta() meta: RequestMeta, @Param('id') id: string) {
    return this.accounts.reportRecovery(user, id, meta);
  }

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
