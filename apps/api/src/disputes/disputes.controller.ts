import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import {
  acceptDisputeSchema,
  appealDisputeSchema,
  contestDisputeSchema,
  evidenceUploadSchema,
  openDisputeSchema,
  rejectReturnSchema,
  returnShipmentSchema,
  type AcceptDisputeInput,
  type AppealDisputeInput,
  type ContestDisputeInput,
  type EvidenceUploadInput,
  type OpenDisputeInput,
  type RejectReturnInput,
  type ReturnShipmentInput,
} from './disputes.schemas.js';
import { DisputesService } from './disputes.service.js';
import { AllowSuspended } from '../penalties/account-standing.guard.js';

/** Sipariş uyuşmazlığı (Faz 7a, ADR-0044) ve iade kargosu (Faz 7b, ADR-0045): yalnızca taraflar. */
@AllowSuspended()
@Controller('v1/orders/:id/dispute')
export class DisputesController {
  constructor(private readonly disputes: DisputesService) {}

  @Post('uploads')
  @HttpCode(HttpStatus.OK)
  upload(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(evidenceUploadSchema)) body: EvidenceUploadInput,
  ) {
    return this.disputes.createUpload(user, id, body);
  }

  @Post()
  open(
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(openDisputeSchema)) body: OpenDisputeInput,
  ) {
    return this.disputes.open(user, id, body, meta);
  }

  @Get()
  view(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.disputes.view(user, id);
  }

  @Post('accept')
  @HttpCode(HttpStatus.OK)
  accept(
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(acceptDisputeSchema)) body: AcceptDisputeInput,
  ) {
    return this.disputes.accept(user, id, body, meta);
  }

  @Post('contest')
  @HttpCode(HttpStatus.OK)
  contest(
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(contestDisputeSchema)) body: ContestDisputeInput,
  ) {
    return this.disputes.contest(user, id, body, meta);
  }

  @Post('withdraw')
  @HttpCode(HttpStatus.OK)
  withdraw(@CurrentUser() user: AuthUser, @Meta() meta: RequestMeta, @Param('id') id: string) {
    return this.disputes.withdraw(user, id, meta);
  }

  /** Alıcı iade kargo kodu alır (tekrar güvenli). */
  @Post('return')
  @HttpCode(HttpStatus.OK)
  shipReturn(
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(returnShipmentSchema)) body: ReturnShipmentInput,
  ) {
    return this.disputes.shipReturn(user, id, body, meta);
  }

  /** Satıcı iadeyi kontrol etti, sorun yok: tam iade. */
  @Post('return/received')
  @HttpCode(HttpStatus.OK)
  returnReceived(
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
    @Param('id') id: string,
  ) {
    return this.disputes.returnReceived(user, id, meta);
  }

  /** Satıcı iadeye itiraz eder (eksik, farklı, hasarlı ürün döndü): hakeme geçer. */
  @Post('return/rejected')
  @HttpCode(HttpStatus.OK)
  returnRejected(
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(rejectReturnSchema)) body: RejectReturnInput,
  ) {
    return this.disputes.returnRejected(user, id, body, meta);
  }

  /** Taraf hakem kararına itiraz eder (bir kez, süresinde). */
  @Post('appeal')
  @HttpCode(HttpStatus.OK)
  appeal(
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(appealDisputeSchema)) body: AppealDisputeInput,
  ) {
    return this.disputes.appeal(user, id, body, meta);
  }
}
