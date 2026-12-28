import type { Market } from '@argus/types';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, Public } from '../auth/decorators.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { RequireKycLevel } from '../kyc/require-kyc.guard.js';
import { Restrictable } from '../penalties/account-standing.guard.js';
import { RequireStaff } from '../staff/staff.guard.js';
import { couponInputSchema, type CouponInput } from './coupons.schemas.js';
import { CouponsService } from './coupons.service.js';

const marketOf = (value: string) => value.toUpperCase() as Market;
const pageOf = (value: unknown) => {
  const number = typeof value === 'string' ? Number(value) : 0;
  return Number.isInteger(number) && number >= 0 && number < 1000 ? number : 0;
};
const SOURCES = ['STORE', 'PLATFORM'] as const;

/** Alıcının gördüğü kuponlar (rakip 2, ADR-0119). */
@Controller('v1/coupons')
export class CouponsController {
  constructor(private readonly coupons: CouponsService) {}

  /** Bir mağazanın açık kuponları. Önbelleksiz: kapatılan kupon hemen kaybolur. */
  @Public()
  @Get()
  listed(@Ctx() ctx: RequestContext, @Query('store') slug: unknown) {
    return this.coupons.ofSlug(ctx.market, typeof slug === 'string' ? slug.slice(0, 64) : '');
  }

  @Get('mine')
  mine(@CurrentUser() user: AuthUser) {
    return this.coupons.mine(user);
  }
}

/** Mağazanın kuponları: yalnızca sahibi (çalışan göremez, ADR-0058). */
@Controller('v1/me/coupons')
export class MyStoreCouponsController {
  constructor(private readonly coupons: CouponsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.coupons.ofStore(user);
  }

  @Post()
  @RequireKycLevel(3)
  @Restrictable()
  create(
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
    @Body(new ZodBodyPipe(couponInputSchema)) body: CouponInput,
  ) {
    return this.coupons.createForStore(user, body, meta);
  }

  @Post(':id/disable')
  @HttpCode(HttpStatus.OK)
  disable(@CurrentUser() user: AuthUser, @Meta() meta: RequestMeta, @Param('id') id: string) {
    return this.coupons.disableForStore(user, id, meta);
  }
}

/** Argus kuponları ve mağaza kuponlarının izlenmesi. */
@RequireStaff('FINANCE')
@Controller('v1/admin/:market/coupons')
export class AdminCouponsController {
  constructor(private readonly coupons: CouponsService) {}

  @Get()
  list(
    @Param('market') market: string,
    @Query('source') source: unknown,
    @Query('page') page: unknown,
  ) {
    return this.coupons.adminList(marketOf(market), {
      source: SOURCES.find((s) => s === source),
      page: pageOf(page),
    });
  }

  @Post()
  create(
    @Param('market') market: string,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
    @Body(new ZodBodyPipe(couponInputSchema)) body: CouponInput,
  ) {
    return this.coupons.createForPlatform(marketOf(market), user, body, meta);
  }

  @Post(':id/disable')
  @HttpCode(HttpStatus.OK)
  disable(
    @Param('market') market: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.coupons.disableForPlatform(marketOf(market), user, id, meta);
  }
}
