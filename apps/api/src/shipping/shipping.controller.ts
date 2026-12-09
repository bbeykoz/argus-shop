import { CARRIERS } from '@argus/config';
import { isMarket, type Market } from '@argus/types';
import {
  Body,
  Controller,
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
import { Public } from '../auth/decorators.js';
import { AppException } from '../common/app.exception.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { CarrierProviders } from './carrier.provider.js';
import { DevCarrierProvider } from './dev-carrier.provider.js';
import { ShippingWebhooksService } from './shipping-webhooks.service.js';

const notFound = () => new AppException('common.errors.notFound', HttpStatus.NOT_FOUND);

/** Kargo firması bildirimleri: imzayla doğrulanır, oturum gerekmez. */
@Public()
@SkipThrottle()
@Controller('v1/shipping/webhooks')
export class ShippingWebhooksController {
  constructor(private readonly webhooks: ShippingWebhooksService) {}

  @Post(':market/:provider')
  @HttpCode(HttpStatus.OK)
  receive(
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

const advanceSchema = z.strictObject({
  status: z.enum(['ACCEPTED', 'IN_TRANSIT', 'DELIVERED', 'RETURNED']),
});

/**
 * Geliştirme kargo taklidi (yalnızca `CARGO_PROVIDER_*=dev`): gönderiyi bir sonraki duruma
 * taşır. Hareket, kargo firmasının bildirimi gibi imzalı olarak aynı webhook yolundan işlenir.
 */
@Public()
@Controller('v1/dev/shipments')
export class DevShipmentsController {
  constructor(
    private readonly databases: DatabaseRouter,
    @Inject(CarrierProviders) private readonly carriers: CarrierProviders,
    private readonly webhooks: ShippingWebhooksService,
  ) {}

  @Post(':market/:trackingNumber/advance')
  @HttpCode(HttpStatus.OK)
  async advance(
    @Param('market') marketParam: string,
    @Param('trackingNumber') trackingNumber: string,
    @Body(new ZodBodyPipe(advanceSchema)) body: z.output<typeof advanceSchema>,
  ) {
    const code = marketParam.toUpperCase();
    if (!isMarket(code)) throw notFound();
    const market: Market = code;
    const provider = this.carriers.for(market);
    if (!(provider instanceof DevCarrierProvider)) throw notFound();
    const db = this.databases.db(market);
    const shipment = await db.shipment.findFirst({ where: { trackingNumber } });
    if (!shipment || !(CARRIERS as readonly string[]).includes(shipment.carrier)) throw notFound();
    const { headers, rawBody } = provider.simulate({
      market,
      carrier: shipment.carrier as (typeof CARRIERS)[number],
      trackingNumber,
      status: body.status,
    });
    await this.webhooks.handle(market, provider.name, headers, rawBody);
    const updated = await db.shipment.findUniqueOrThrow({ where: { id: shipment.id } });
    return { status: updated.status };
  }
}
