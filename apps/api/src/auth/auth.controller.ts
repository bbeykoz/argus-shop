import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import type { z } from 'zod';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import {
  emailSchema,
  loginSchema,
  mfaLoginSchema,
  refreshSchema,
  registerSchema,
  resetPasswordSchema,
  tokenSchema,
} from './auth.schemas.js';
import { AuthService } from './auth.service.js';
import type { AuthUser } from './auth.types.js';
import { AuthThrottle, CurrentUser, Public } from './decorators.js';
import { AllowSuspended } from '../penalties/account-standing.guard.js';

const ACCEPTED = { status: 'accepted' } as const;

@AuthThrottle()
@AllowSuspended()
@Controller('v1/auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /** Hesap var mı bilgisini sızdırmamak için her zaman 202 döner. */
  @Public()
  @Post('register')
  @HttpCode(HttpStatus.ACCEPTED)
  async register(
    @Body(new ZodBodyPipe(registerSchema)) body: z.output<typeof registerSchema>,
    @Ctx() ctx: RequestContext,
    @Meta() meta: RequestMeta,
  ) {
    await this.auth.register(body, ctx, meta);
    return ACCEPTED;
  }

  @Public()
  @Post('verify-email')
  @HttpCode(HttpStatus.NO_CONTENT)
  async verifyEmail(
    @Body(new ZodBodyPipe(tokenSchema)) body: z.output<typeof tokenSchema>,
    @Meta() meta: RequestMeta,
  ) {
    await this.auth.verifyEmail(body.token, meta);
  }

  @Public()
  @Post('verify-email/resend')
  @HttpCode(HttpStatus.ACCEPTED)
  async resendVerification(
    @Body(new ZodBodyPipe(emailSchema)) body: z.output<typeof emailSchema>,
    @Ctx() ctx: RequestContext,
  ) {
    await this.auth.resendVerification(body.email, ctx);
    return ACCEPTED;
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  login(
    @Body(new ZodBodyPipe(loginSchema)) body: z.output<typeof loginSchema>,
    @Ctx() ctx: RequestContext,
    @Meta() meta: RequestMeta,
  ) {
    return this.auth.login(body, ctx, meta);
  }

  @Public()
  @Post('login/mfa')
  @HttpCode(HttpStatus.OK)
  loginMfa(
    @Body(new ZodBodyPipe(mfaLoginSchema)) body: z.output<typeof mfaLoginSchema>,
    @Meta() meta: RequestMeta,
  ) {
    return this.auth.completeMfa(body.mfaToken, body.code, meta);
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  refresh(
    @Body(new ZodBodyPipe(refreshSchema)) body: z.output<typeof refreshSchema>,
    @Meta() meta: RequestMeta,
  ) {
    return this.auth.refresh(body.refreshToken, meta);
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@CurrentUser() user: AuthUser, @Meta() meta: RequestMeta) {
    await this.auth.logout(user, meta);
  }

  @Post('logout-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logoutAll(@CurrentUser() user: AuthUser, @Meta() meta: RequestMeta) {
    await this.auth.logoutAll(user, meta);
  }

  @Get('sessions')
  sessions(@CurrentUser() user: AuthUser) {
    return this.auth.listSessions(user);
  }

  @Delete('sessions/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async revokeSession(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Meta() meta: RequestMeta,
  ) {
    await this.auth.revokeSession(user, id, meta);
  }

  @Public()
  @Post('password/forgot')
  @HttpCode(HttpStatus.ACCEPTED)
  async forgotPassword(
    @Body(new ZodBodyPipe(emailSchema)) body: z.output<typeof emailSchema>,
    @Ctx() ctx: RequestContext,
    @Meta() meta: RequestMeta,
  ) {
    await this.auth.requestPasswordReset(body.email, ctx, meta);
    return ACCEPTED;
  }

  @Public()
  @Post('password/reset')
  @HttpCode(HttpStatus.NO_CONTENT)
  async resetPassword(
    @Body(new ZodBodyPipe(resetPasswordSchema)) body: z.output<typeof resetPasswordSchema>,
    @Meta() meta: RequestMeta,
  ) {
    await this.auth.resetPassword(body.token, body.password, meta);
  }
}
