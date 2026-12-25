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
import type { PromotionPurchaseStatus } from '../generated/prisma/client.js';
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
    const target = await this.find(sessionRef);
    return {
      market: target.market,
      status: target.status,
      amount: { amountMinor: Number(target.amountMinor), currency: target.currency },
      listingTitle: target.title,
      purpose: target.purpose,
      orderId: target.order ? encodeId(target.market, target.order.id) : null,
      groupId: target.groupId ? encodeId(target.market, target.groupId) : null,
      orderStatus: target.order?.status ?? null,
      listingId: target.purpose === 'promotion' ? target.listingId : null,
    };
  }

  @Post(':session/complete')
  @HttpCode(HttpStatus.OK)
  async complete(
    @Param('session') sessionRef: string,
    @Body(new ZodBodyPipe(outcomeSchema)) body: z.output<typeof outcomeSchema>,
  ) {
    const target = await this.find(sessionRef);
    const { headers, rawBody } = target.provider.simulate(
      {
        sessionRef,
        market: target.market,
        paymentId: target.id,
        amountMinor: Number(target.amountMinor),
        currency: target.currency,
        returnUrl: '',
        ...(target.items ? { items: target.items } : {}),
      },
      body.outcome,
    );
    await this.webhooks.handle(target.market, target.provider.name, headers, rawBody);
    return { status: (await this.find(sessionRef)).status };
  }

  /** Oturumun sahibi: sipariş veya sepet ödemesi (ADR-0100), doping alımı (ADR-0056) veya abonelik (ADR-0057). */
  private async find(sessionRef: string) {
    const parsed = parseDevSessionRef(sessionRef);
    if (!parsed) throw notFound();
    const market: Market = parsed.market;
    const provider = this.providers.for(market);
    if (!(provider instanceof DevPaymentProvider)) throw notFound();
    const db = this.databases.db(market);
    const payment = await db.payment.findUnique({ where: { sessionRef } });
    if (payment) {
      const order = await db.order.findUniqueOrThrow({ where: { id: payment.orderId } });
      return {
        market,
        provider,
        id: payment.id,
        status: payment.status,
        amountMinor: payment.amountMinor,
        currency: payment.currency,
        title: order.listingTitle,
        order: { id: order.id, status: order.status },
        listingId: order.listingId,
        groupId: null,
        items: null,
        purpose: 'order' as const,
      };
    }
    const basket = await db.groupPayment.findUnique({ where: { sessionRef } });
    if (basket) {
      const shares = await db.payment.findMany({
        where: { groupPaymentId: basket.id },
        orderBy: { id: 'asc' },
        select: { id: true, orderId: true },
      });
      const orders = await db.order.findMany({
        where: { id: { in: shares.map((share) => share.orderId) } },
        orderBy: { id: 'asc' },
        select: { listingTitle: true },
      });
      return {
        market,
        provider,
        id: basket.id,
        status: basket.status,
        amountMinor: basket.amountMinor,
        currency: basket.currency,
        title: orders.map((order) => order.listingTitle).join(' + '),
        order: null,
        listingId: null,
        groupId: basket.groupId,
        items: shares.map((share) => share.id),
        purpose: 'cart' as const,
      };
    }
    const status = (value: PromotionPurchaseStatus) =>
      value === 'PAID' ? ('SUCCEEDED' as const) : value;
    const purchase = await db.promotionPurchase.findUnique({ where: { sessionRef } });
    if (purchase) {
      return {
        market,
        provider,
        id: purchase.id,
        status: status(purchase.status),
        amountMinor: purchase.amountMinor,
        currency: purchase.currency,
        title: purchase.listingTitle,
        order: null,
        listingId: purchase.listingId,
        groupId: null,
        items: null,
        purpose: 'promotion' as const,
      };
    }
    // Mağaza aboneliği (ADR-0057): başlık mağaza adı.
    const subscription = await db.storePurchase.findUnique({ where: { sessionRef } });
    if (!subscription) throw notFound();
    const store = await db.store.findUnique({
      where: { userId: subscription.userId },
      select: { name: true },
    });
    return {
      market,
      provider,
      id: subscription.id,
      status: status(subscription.status),
      amountMinor: subscription.amountMinor,
      currency: subscription.currency,
      title: store?.name ?? subscription.plan,
      order: null,
      listingId: null,
      groupId: null,
      items: null,
      purpose: 'store' as const,
    };
  }
}
