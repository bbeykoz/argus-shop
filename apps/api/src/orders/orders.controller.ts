import {
  Body,
  Controller,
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
import { CurrentUser } from '../auth/decorators.js';
import { AppException } from '../common/app.exception.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { RequireKycLevel } from '../kyc/require-kyc.guard.js';
import { ShippingService } from '../shipping/shipping.service.js';
import {
  appointmentSchema,
  createOrderSchema,
  handoverSchema,
  listQuerySchema,
  quoteSchema,
  shipmentSchema,
  type AppointmentInput,
  type CreateOrderInput,
  type HandoverInput,
  type QuoteInput,
  type ShipmentInput,
} from './orders.schemas.js';
import { OrdersService } from './orders.service.js';
import { AllowSuspended } from '../penalties/account-standing.guard.js';
import { RequireCurrentTerms } from '../legal/current-terms.guard.js';

/** Siparişler (Faz 5c, ADR-0032). Satın alma telefon doğrulaması (KYC 1) ister. */
@AllowSuspended()
@Controller('v1/orders')
export class OrdersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly shipping: ShippingService,
  ) {}

  @AllowSuspended(false)
  @Post('quote')
  @HttpCode(HttpStatus.OK)
  quote(
    @CurrentUser() user: AuthUser,
    @Ctx() ctx: RequestContext,
    @Body(new ZodBodyPipe(quoteSchema)) body: QuoteInput,
  ) {
    return this.orders.quote(user, ctx.locale, body);
  }

  @AllowSuspended(false)
  @Post()
  @RequireKycLevel(1)
  @RequireCurrentTerms()
  create(
    @CurrentUser() user: AuthUser,
    @Ctx() ctx: RequestContext,
    @Meta() meta: RequestMeta,
    @Headers('idempotency-key') key: string | undefined,
    @Body(new ZodBodyPipe(createOrderSchema)) body: CreateOrderInput,
  ) {
    return this.orders.create(user, ctx.locale, meta, key, body);
  }

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: unknown) {
    const parsed = listQuerySchema.safeParse(query);
    if (!parsed.success) {
      throw new AppException('common.errors.validation', HttpStatus.BAD_REQUEST);
    }
    const { role, cursor, q, state } = parsed.data;
    return this.orders.list(user, role, cursor, { q, state });
  }

  /** Hesap özeti: sırası kullanıcıda olan sipariş sayısı. */
  @Get('waiting')
  waiting(@CurrentUser() user: AuthUser) {
    return this.orders.waiting(user);
  }

  @Get(':id')
  detail(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.orders.detail(user, id);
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
    return this.orders.pay(user, ctx.locale, meta, id);
  }

  @Post(':id/shipment')
  @HttpCode(HttpStatus.OK)
  ship(
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(shipmentSchema)) body: ShipmentInput,
  ) {
    return this.shipping.ship(user, id, body, meta);
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  approve(@CurrentUser() user: AuthUser, @Meta() meta: RequestMeta, @Param('id') id: string) {
    return this.orders.act(user, id, 'approve', meta);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  cancel(@CurrentUser() user: AuthUser, @Meta() meta: RequestMeta, @Param('id') id: string) {
    return this.orders.act(user, id, 'cancel', meta);
  }

  /** Ödenmemiş siparişten vazgeçme; askıdaki hesap da yapabilir (yalnızca ürünü bırakır). */
  @Post(':id/abandon')
  @HttpCode(HttpStatus.OK)
  abandon(@CurrentUser() user: AuthUser, @Meta() meta: RequestMeta, @Param('id') id: string) {
    return this.orders.abandon(user, id, meta);
  }

  /** Kapora (Faz 8h): alıcı satıştan vazgeçer, kapora satıcıya geçer. */
  @Post(':id/deposit/forfeit')
  @HttpCode(HttpStatus.OK)
  forfeit(@CurrentUser() user: AuthUser, @Meta() meta: RequestMeta, @Param('id') id: string) {
    return this.orders.act(user, id, 'forfeit', meta);
  }

  /** Kapora: satıcı noter veya tapu randevusunu girer ya da değiştirir. */
  @Put(':id/appointment')
  appointment(
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(appointmentSchema)) body: AppointmentInput,
  ) {
    return this.orders.setAppointment(user, id, body, meta);
  }

  /** Elden teslim: satıcının gösterdiği tek kullanımlık kod (PIN + QR içeriği). */
  @Get(':id/handover-code')
  handoverCode(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.orders.handoverCode(user, id);
  }

  @Post(':id/handover-code/rotate')
  @HttpCode(HttpStatus.OK)
  rotateHandoverCode(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.orders.rotateHandoverCode(user, id);
  }

  /** Alıcı kodu okutur: teslim tamamlanır, para satıcıya geçer. */
  @Post(':id/handover')
  @HttpCode(HttpStatus.OK)
  handover(
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(handoverSchema)) body: HandoverInput,
  ) {
    return this.orders.handover(user, id, body.code, meta);
  }
}
