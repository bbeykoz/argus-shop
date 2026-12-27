import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import type { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { AuthThrottle, CurrentUser, Public } from '../auth/decorators.js';
import { AppException } from '../common/app.exception.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { AllowSuspended } from '../penalties/account-standing.guard.js';
import { DevSocialProvider } from './dev-social.provider.js';
import { SocialProvider } from './social-provider.js';
import {
  devConsentSchema,
  socialCompleteSchema,
  socialLinkSchema,
  socialProviderParam,
  socialRegisterSchema,
  socialStartSchema,
} from './social.schemas.js';
import { SocialService } from './social.service.js';

/** Google / Apple ile giriş (rakip 3a, ADR-0121). */
@AuthThrottle()
@AllowSuspended()
@Controller('v1/auth/social')
export class SocialAuthController {
  constructor(private readonly social: SocialService) {}

  @Public()
  @Post('start')
  @HttpCode(HttpStatus.OK)
  start(
    @Body(new ZodBodyPipe(socialStartSchema)) body: z.output<typeof socialStartSchema>,
    @Ctx() ctx: RequestContext,
  ) {
    return this.social.start(body.provider, body.locale ?? ctx.locale, ctx.market);
  }

  @Public()
  @Post('complete')
  @HttpCode(HttpStatus.OK)
  complete(
    @Body(new ZodBodyPipe(socialCompleteSchema)) body: z.output<typeof socialCompleteSchema>,
    @Ctx() ctx: RequestContext,
    @Meta() meta: RequestMeta,
  ) {
    return this.social.complete(body, ctx, meta);
  }

  @Public()
  @Post('register')
  @HttpCode(HttpStatus.OK)
  register(
    @Body(new ZodBodyPipe(socialRegisterSchema)) body: z.output<typeof socialRegisterSchema>,
    @Ctx() ctx: RequestContext,
    @Meta() meta: RequestMeta,
  ) {
    return this.social.register(body, ctx, meta);
  }

  @Public()
  @Post('link')
  @HttpCode(HttpStatus.OK)
  link(
    @Body(new ZodBodyPipe(socialLinkSchema)) body: z.output<typeof socialLinkSchema>,
    @Ctx() ctx: RequestContext,
    @Meta() meta: RequestMeta,
  ) {
    return this.social.link(body, ctx, meta);
  }
}

@AllowSuspended()
@Controller('v1/me/social-accounts')
export class SocialAccountsController {
  constructor(private readonly social: SocialService) {}

  @Get()
  mine(@CurrentUser() user: AuthUser) {
    return this.social.mine(user);
  }

  @Delete(':provider')
  @HttpCode(HttpStatus.NO_CONTENT)
  async unlink(
    @CurrentUser() user: AuthUser,
    @Param('provider') rawProvider: string,
    @Meta() meta: RequestMeta,
  ) {
    const provider = socialProviderParam.safeParse(rawProvider);
    if (!provider.success) {
      throw new AppException('auth.errors.socialNotLinked', HttpStatus.NOT_FOUND);
    }
    await this.social.unlink(user, provider.data, meta);
  }
}

/** Geliştirme onay sayfasının ucu; gerçek sağlayıcı seçiliyken 404. */
@AuthThrottle()
@Public()
@Controller('v1/dev/social')
export class DevSocialController {
  constructor(private readonly provider: SocialProvider) {}

  @Post('consent')
  @HttpCode(HttpStatus.OK)
  consent(@Body(new ZodBodyPipe(devConsentSchema)) body: z.output<typeof devConsentSchema>) {
    if (!(this.provider instanceof DevSocialProvider)) {
      throw new AppException('common.errors.notFound', HttpStatus.NOT_FOUND);
    }
    return { code: this.provider.consent({ ...body, name: body.name || null }) };
  }
}
