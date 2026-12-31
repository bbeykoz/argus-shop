import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, Public } from '../auth/decorators.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { couponCodeSchema } from '../coupons/coupons.schemas.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { RequireKycLevel } from '../kyc/require-kyc.guard.js';
import { RequireCurrentTerms } from '../legal/current-terms.guard.js';
import { AllowSuspended } from '../penalties/account-standing.guard.js';
import {
  cartCheckoutSchema,
  cartItemSchema,
  guestCartSchema,
  type CartCheckoutInput,
  type CartItemInput,
  type GuestCartInput,
} from './cart.schemas.js';
import { CartService } from './cart.service.js';

/**
 * Sepet (giydirme d2, ADR-0100). Satın alma telefon doğrulaması (KYC 1) ister. Satır kimliği
 * (`ref`) ilan ya da ilan ve seçeneğidir (`<ilan>_<seçenek>`, ADR-0138).
 */
@AllowSuspended()
@Controller('v1/cart')
export class CartController {
  constructor(private readonly cart: CartService) {}

  @Get()
  view(
    @CurrentUser() user: AuthUser,
    @Ctx() ctx: RequestContext,
    @Query('coupon') coupon: unknown,
  ) {
    const code = couponCodeSchema.safeParse(coupon);
    return this.cart.view(user, ctx.locale, code.success ? code.data : undefined);
  }

  @Get('count')
  count(@CurrentUser() user: AuthUser) {
    return this.cart.count(user);
  }

  /** Girişsiz sepet: satırlar istekte gelir, hiçbir şey yazılmaz (giydirme d5). */
  @Public()
  @Post('preview')
  @HttpCode(HttpStatus.OK)
  preview(
    @Ctx() ctx: RequestContext,
    @Body(new ZodBodyPipe(guestCartSchema)) body: GuestCartInput,
  ) {
    return this.cart.preview(ctx.market, ctx.locale, body.items);
  }

  /** Girişten sonra: girişsiz sepet hesabınkine katılır. */
  @AllowSuspended(false)
  @Post('merge')
  @HttpCode(HttpStatus.OK)
  merge(
    @CurrentUser() user: AuthUser,
    @Body(new ZodBodyPipe(guestCartSchema)) body: GuestCartInput,
  ) {
    return this.cart.merge(user, body.items);
  }

  @AllowSuspended(false)
  @Put('items/:ref')
  @HttpCode(HttpStatus.NO_CONTENT)
  put(
    @CurrentUser() user: AuthUser,
    @Param('ref') ref: string,
    @Body(new ZodBodyPipe(cartItemSchema)) body: CartItemInput,
  ) {
    return this.cart.put(user, ref, body.quantity);
  }

  /** "Sepete Ekle": adet sepettekinin üstüne eklenir. */
  @AllowSuspended(false)
  @Post('items/:ref')
  @HttpCode(HttpStatus.OK)
  add(
    @CurrentUser() user: AuthUser,
    @Param('ref') ref: string,
    @Body(new ZodBodyPipe(cartItemSchema)) body: CartItemInput,
  ) {
    return this.cart.add(user, ref, body.quantity);
  }

  @Delete('items/:ref')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentUser() user: AuthUser, @Param('ref') ref: string) {
    return this.cart.remove(user, ref);
  }

  @AllowSuspended(false)
  @Post('checkout')
  @RequireKycLevel(1)
  @RequireCurrentTerms()
  checkout(
    @CurrentUser() user: AuthUser,
    @Ctx() ctx: RequestContext,
    @Meta() meta: RequestMeta,
    @Headers('idempotency-key') key: string | undefined,
    @Body(new ZodBodyPipe(cartCheckoutSchema)) body: CartCheckoutInput,
  ) {
    return this.cart.checkout(user, ctx.locale, meta, key, body);
  }
}

/** Birlikte ödenen siparişler: durum ve yeniden ödeme. */
@AllowSuspended()
@Controller('v1/checkouts')
export class CheckoutsController {
  constructor(private readonly cart: CartService) {}

  @Get(':id')
  detail(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.cart.group(user, id);
  }

  @AllowSuspended(false)
  @Post(':id/pay')
  @HttpCode(HttpStatus.OK)
  pay(
    @CurrentUser() user: AuthUser,
    @Ctx() ctx: RequestContext,
    @Meta() meta: RequestMeta,
    @Param('id') id: string,
  ) {
    return this.cart.pay(user, ctx.locale, meta, id);
  }

  /** Askıdaki hesap da vazgeçebilir: yalnızca ayrılmış ürünleri bırakır. */
  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  cancel(@CurrentUser() user: AuthUser, @Meta() meta: RequestMeta, @Param('id') id: string) {
    return this.cart.cancel(user, meta, id);
  }
}
