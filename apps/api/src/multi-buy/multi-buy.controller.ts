import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, Public } from '../auth/decorators.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { RequireKycLevel } from '../kyc/require-kyc.guard.js';
import { Restrictable } from '../penalties/account-standing.guard.js';
import { multiBuyInputSchema, type MultiBuyInput } from './multi-buy.schemas.js';
import { MultiBuyService } from './multi-buy.service.js';

/** Alıcının gördüğü çoklu alım kampanyaları (ADR-0144). */
@Controller('v1/multi-buy')
export class MultiBuyController {
  constructor(private readonly multiBuys: MultiBuyService) {}

  /** Bir mağazanın yürürlükteki kampanyaları. */
  @Public()
  @Get()
  ofStore(@Ctx() ctx: RequestContext, @Query('store') slug: unknown) {
    const value = typeof slug === 'string' ? slug.slice(0, 64) : '';
    return this.multiBuys.ofSlug(ctx.market, ctx.locale, value);
  }

  /** Mağazalar sayfasının rafı: kampanyalı mağazalar ve ürünlerinden örnekler. */
  @Public()
  @Get('shelf')
  shelf(@Ctx() ctx: RequestContext) {
    return this.multiBuys.shelf(ctx.market, ctx.locale);
  }
}

/** Mağazanın kampanyaları: yalnızca sahibi (çalışan göremez, ADR-0058). */
@Controller('v1/me/multi-buy')
export class MyMultiBuyController {
  constructor(private readonly multiBuys: MultiBuyService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Ctx() ctx: RequestContext) {
    return this.multiBuys.mine(user, ctx.locale);
  }

  @Post()
  @RequireKycLevel(3)
  @Restrictable()
  create(
    @CurrentUser() user: AuthUser,
    @Ctx() ctx: RequestContext,
    @Meta() meta: RequestMeta,
    @Body(new ZodBodyPipe(multiBuyInputSchema)) body: MultiBuyInput,
  ) {
    return this.multiBuys.create(user, ctx.locale, body, meta);
  }

  @Post(':id/disable')
  @HttpCode(HttpStatus.OK)
  disable(
    @CurrentUser() user: AuthUser,
    @Ctx() ctx: RequestContext,
    @Meta() meta: RequestMeta,
    @Param('id') id: string,
  ) {
    return this.multiBuys.disable(user, ctx.locale, id, meta);
  }
}
