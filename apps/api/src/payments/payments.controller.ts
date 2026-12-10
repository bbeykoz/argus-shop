import { encodeId, isMarket, type Market } from '@argus/types';
import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Req,
  type RawBodyRequest,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request } from 'express';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, Public } from '../auth/decorators.js';
import { AppException } from '../common/app.exception.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { RequireKycLevel } from '../kyc/require-kyc.guard.js';
import { DevPaymentProvider, parseDevSessionRef } from './dev-payment.provider.js';
import { PaymentProviders } from './payment.provider.js';
import { PaymentWebhooksService } from './payment-webhooks.service.js';
import { PaymentsService } from './payments.service.js';
import { AllowSuspended } from '../penalties/account-standing.guard.js';

const notFound = () => new AppException('common.errors.notFound', HttpStatus.NOT_FOUND);

/** Kuruluş bildirimleri: imzayla doğrulanır, oturum gerekmez. */
@Public()
@SkipThrottle()
@Controller('v1/payments/webhooks')
export class PaymentWebhooksController {
  constructor(private readonly webhooks: PaymentWebhooksService) {}

  @Post(':market/:provider')
  @HttpCode(HttpStatus.OK)
  async receive(
    @Param('market') market: string,
    @Param('provider') provider: string,
    @Headers() headers: Record<string, string | string[] | undefined>,
    @Req() request: RawBodyRequest<Request>,
  ) {
    const code = market.toUpperCase();
    if (!isMarket(code)) throw notFound();
    return this.webhooks.handle(code, provider, headers, request.rawBody);
  }
}

/** Satıcının ödeme kuruluşu kaydı (alt üye işyeri). */
@AllowSuspended()
@Controller('v1/me/seller-account')
export class SellerAccountController {
  constructor(private readonly payments: PaymentsService) {}

  @Get()
  status(@CurrentUser() user: AuthUser) {
    return this.payments.sellerAccount(user);
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  @RequireKycLevel(2)
  onboard(@CurrentUser() user: AuthUser) {
    return this.payments.onboardSeller(user);
  }
}

const outcomeSchema = z.strictObject({ outcome: z.enum(['success', 'failure']) });

/**
 * Geliştirme ödeme sayfasının arka ucu (yalnızca `PAYMENT_PROVIDER_*=dev`). Gerçek kuruluşta
 * ödeme sayfası ve bildirim kuruluşundur; burada sonuç imzalı bildirim olarak aynı webhook
 * yolundan işlenir.
 */
@Public()
@Controller('v1/dev/payments')
export class DevPaymentsController {
  constructor(
    private readonly databases: DatabaseRouter,
    @Inject(PaymentProviders) private readonly providers: PaymentProviders,
    private readonly webhooks: PaymentWebhooksService,
  ) {}

  @Get(':session')
  async session(@Param('session') sessionRef: string) {
    const { market, payment, order } = await this.find(sessionRef);
    return {
      market,
      status: payment.status,
      amount: { amountMinor: Number(payment.amountMinor), currency: payment.currency },
      listingTitle: order.listingTitle,
      orderId: encodeId(market, order.id),
      orderStatus: order.status,
    };
  }

  @Post(':session/complete')
  @HttpCode(HttpStatus.OK)
  async complete(
    @Param('session') sessionRef: string,
    @Body(new ZodBodyPipe(outcomeSchema)) body: z.output<typeof outcomeSchema>,
  ) {
    const { market, payment, provider } = await this.find(sessionRef);
    const { headers, rawBody } = provider.simulate(
      {
        sessionRef,
        market,
        paymentId: payment.id,
        amountMinor: Number(payment.amountMinor),
        currency: payment.currency,
        returnUrl: '',
      },
      body.outcome,
    );
    await this.webhooks.handle(market, provider.name, headers, rawBody);
    const updated = await this.databases
      .db(market)
      .payment.findUniqueOrThrow({ where: { id: payment.id } });
    return { status: updated.status };
  }

  private async find(sessionRef: string) {
    const parsed = parseDevSessionRef(sessionRef);
    if (!parsed) throw notFound();
    const market: Market = parsed.market;
    const provider = this.providers.for(market);
    if (!(provider instanceof DevPaymentProvider)) throw notFound();
    const db = this.databases.db(market);
    const payment = await db.payment.findUnique({ where: { sessionRef } });
    if (!payment) throw notFound();
    const order = await db.order.findUniqueOrThrow({ where: { id: payment.orderId } });
    return { market, payment, order, provider };
  }
}
