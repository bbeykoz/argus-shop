import { Body, Controller, Get, HttpCode, HttpStatus, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { AuthThrottle, CurrentUser } from '../auth/decorators.js';
import { PASSWORD_MAX_LENGTH } from '../auth/password.service.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { PrivacyService } from './privacy.service.js';
import { AllowSuspended } from '../penalties/account-standing.guard.js';

const marketingSchema = z.strictObject({ granted: z.boolean() });
const deletionSchema = z.strictObject({
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  code: z.string().trim().min(6).max(20).optional(),
});

@AllowSuspended()
@Controller('v1/me')
export class PrivacyController {
  constructor(private readonly privacy: PrivacyService) {}

  @Get('consents')
  consents(@CurrentUser() user: AuthUser) {
    return this.privacy.consents(user);
  }

  @Put('consents/marketing')
  setMarketing(
    @CurrentUser() user: AuthUser,
    @Body(new ZodBodyPipe(marketingSchema)) body: z.output<typeof marketingSchema>,
    @Meta() meta: RequestMeta,
  ) {
    return this.privacy.setMarketingConsent(user, body.granted, meta);
  }

  @Get('data-requests')
  dataRequests(@CurrentUser() user: AuthUser) {
    return this.privacy.dataRequests(user);
  }

  /** Verilerimi indir: dosya hazırlanınca e-postayla süreli bağlantı gönderilir. */
  @Post('data-export')
  @HttpCode(HttpStatus.ACCEPTED)
  requestExport(@CurrentUser() user: AuthUser, @Meta() meta: RequestMeta) {
    return this.privacy.requestExport(user, meta);
  }

  /** Hesabımı sil: parola (ve açıksa iki adımlı doğrulama kodu) gerekir. */
  @Post('delete')
  @HttpCode(HttpStatus.ACCEPTED)
  @AuthThrottle()
  requestDeletion(
    @CurrentUser() user: AuthUser,
    @Body(new ZodBodyPipe(deletionSchema)) body: z.output<typeof deletionSchema>,
    @Meta() meta: RequestMeta,
  ) {
    return this.privacy.requestDeletion(user, body, meta);
  }

  @Post('delete/cancel')
  @HttpCode(HttpStatus.NO_CONTENT)
  async cancelDeletion(@CurrentUser() user: AuthUser, @Meta() meta: RequestMeta) {
    await this.privacy.cancelDeletion(user, meta);
  }
}
