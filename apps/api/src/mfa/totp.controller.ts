import { Body, Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { AuthThrottle, CurrentUser } from '../auth/decorators.js';
import { PASSWORD_MAX_LENGTH } from '../auth/password.service.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { TotpService } from './totp.service.js';
import { AllowSuspended } from '../penalties/account-standing.guard.js';

const codeSchema = z.strictObject({ code: z.string().trim().min(6).max(20) });
/** Kapatma ve yedek kod yenileme: parola + ikinci faktör. */
const disableSchema = z.strictObject({
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  code: z.string().trim().min(6).max(20),
});

@AuthThrottle()
@AllowSuspended()
@Controller('v1/me/2fa/totp')
export class TotpController {
  constructor(private readonly totp: TotpService) {}

  @Post('setup')
  @HttpCode(HttpStatus.OK)
  setup(@CurrentUser() user: AuthUser) {
    return this.totp.setup(user);
  }

  @Post('enable')
  @HttpCode(HttpStatus.OK)
  enable(
    @CurrentUser() user: AuthUser,
    @Body(new ZodBodyPipe(codeSchema)) body: z.output<typeof codeSchema>,
    @Meta() meta: RequestMeta,
  ) {
    return this.totp.enable(user, body.code, meta);
  }

  @Get('recovery-codes')
  remainingRecoveryCodes(@CurrentUser() user: AuthUser) {
    return this.totp.remainingRecoveryCodes(user);
  }

  /** Yeni yedek kodlar; eskiler geçersiz olur (parola ve ikinci faktör gerekir). */
  @Post('recovery-codes')
  @HttpCode(HttpStatus.OK)
  regenerateRecoveryCodes(
    @CurrentUser() user: AuthUser,
    @Body(new ZodBodyPipe(disableSchema)) body: z.output<typeof disableSchema>,
    @Meta() meta: RequestMeta,
  ) {
    return this.totp.regenerateRecoveryCodes(user, body.password, body.code, meta);
  }

  @Post('disable')
  @HttpCode(HttpStatus.NO_CONTENT)
  async disable(
    @CurrentUser() user: AuthUser,
    @Body(new ZodBodyPipe(disableSchema)) body: z.output<typeof disableSchema>,
    @Meta() meta: RequestMeta,
  ) {
    await this.totp.disable(user, body.password, body.code, meta);
  }
}
