import type { Market } from '@argus/types';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { AppException } from '../common/app.exception.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { CarrierProviders, CarrierSignatureError, type CarrierEvent } from './carrier.provider.js';
import { ShippingService } from './shipping.service.js';

/** Hatasız ama işlenmemiş olay bu süre içinde "işleniyor" sayılır. */
const IN_FLIGHT_MS = 60_000;

const isUniqueViolation = (error: unknown) =>
  (error as { code?: unknown } | null)?.code === 'P2002';

/**
 * Kargo bildirimleri (ADR-0032): ödeme bildirimleriyle aynı desen. İmza doğrulanır, olay
 * (uyarlama, olay kimliği) anahtarıyla kutuya yazılır, işlenmişse tekrar işlenmez; aynı olay
 * işlenirken gelen kopya 409 alır.
 */
@Injectable()
export class ShippingWebhooksService {
  private readonly logger = new Logger(ShippingWebhooksService.name);

  constructor(
    private readonly databases: DatabaseRouter,
    @Inject(CarrierProviders) private readonly carriers: CarrierProviders,
    private readonly shipping: ShippingService,
  ) {}

  async handle(
    market: Market,
    providerName: string,
    headers: Readonly<Record<string, string | string[] | undefined>>,
    rawBody: Buffer | undefined,
  ): Promise<{ duplicate: boolean }> {
    const provider = this.carriers.for(market);
    if (provider.name !== providerName) {
      throw new AppException('common.errors.notFound', HttpStatus.NOT_FOUND);
    }
    let event: CarrierEvent;
    try {
      event = provider.webhook({ market, headers, rawBody: rawBody ?? Buffer.alloc(0) });
    } catch (error) {
      if (!(error instanceof CarrierSignatureError)) throw error;
      this.logger.warn(`Geçersiz kargo bildirimi (${market}): ${error.message}`);
      throw new AppException('payment.errors.webhookRejected', HttpStatus.BAD_REQUEST);
    }

    const db = this.databases.db(market);
    const key = { provider_eventId: { provider: provider.name, eventId: event.id } };
    try {
      await db.shippingWebhookEvent.create({
        data: { provider: provider.name, eventId: event.id, payload: event as object },
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const existing = await db.shippingWebhookEvent.findUnique({ where: key });
      if (existing?.processedAt) return { duplicate: true };
      if (existing && !existing.error && Date.now() - existing.createdAt.getTime() < IN_FLIGHT_MS) {
        throw new AppException('payment.errors.conflict', HttpStatus.CONFLICT);
      }
    }
    try {
      const shipment = await db.shipment.findUnique({
        where: {
          carrier_trackingNumber: { carrier: event.carrier, trackingNumber: event.trackingNumber },
        },
      });
      if (shipment) {
        await this.shipping.applyUpdate(market, shipment, event);
      } else {
        // Platform dışı gönderi: kaydedilir, işlem yok.
        this.logger.warn(`Bilinmeyen gönderi bildirimi: ${event.carrier} ${event.trackingNumber}`);
      }
      await db.shippingWebhookEvent.update({
        where: key,
        data: { processedAt: new Date(), error: null },
      });
      return { duplicate: false };
    } catch (error) {
      await db.shippingWebhookEvent.update({
        where: key,
        data: { error: String(error).slice(0, 500) },
      });
      throw error;
    }
  }
}
