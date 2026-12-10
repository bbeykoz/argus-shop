import { getMarketConfig, type ParcelSize } from '@argus/config';
import type { Market } from '@argus/types';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { DisputesService } from '../disputes/disputes.service.js';
import type { Order, Shipment, ShipmentStatus } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { OrderTransitions } from '../orders/order-transitions.service.js';
import { orderSummary } from '../orders/order-view.js';
import { OrdersService } from '../orders/orders.service.js';
import type { ShipmentInput } from '../orders/orders.schemas.js';
import { CarrierProviders, type DeliveryAddress, type TrackingUpdate } from './carrier.provider.js';

/** Takip durumlarının sırası: geri giden hareket (gecikmeli bildirim) durumu geri almaz. */
const RANK: Record<ShipmentStatus, number> = {
  CREATED: 0,
  ACCEPTED: 1,
  IN_TRANSIT: 2,
  DELIVERED: 3,
  RETURNED: 4,
};
const POLL_BATCH = 50;

const conflict = (key: 'payment.errors.invalidTransition' | 'payment.errors.carrierUnavailable') =>
  new AppException(key, HttpStatus.CONFLICT);

/**
 * Kargolama ve takip (Faz 5c, ADR-0032). Platform kodu: gönderi kodu üretilir, sipariş kargo
 * firması teslim alınca "kargolandı" olur. Elle takip: satıcı takip numarasını girer, sipariş
 * hemen "kargolandı" olur, teslim sorguyla izlenir. Teslim hareketi siparişi "teslim edildi"
 * yapar (otomatik onay süresi başlar).
 */
@Injectable()
export class ShippingService {
  private readonly logger = new Logger(ShippingService.name);

  constructor(
    private readonly databases: DatabaseRouter,
    @Inject(CarrierProviders) private readonly carriers: CarrierProviders,
    private readonly orders: OrdersService,
    private readonly transitions: OrderTransitions,
    private readonly pii: PiiCrypto,
    private readonly disputes: DisputesService,
  ) {}

  /** Satıcı kargolar. Aynı istek tekrar gelirse mevcut gönderi döner. */
  async ship(
    auth: AuthUser,
    publicId: string,
    input: ShipmentInput,
    meta: RequestMeta,
    now = new Date(),
  ) {
    const market = auth.market;
    const { order, role } = await this.orders.locate(auth, publicId);
    const cod = order.fulfillment === 'CASH_ON_DELIVERY';
    if (role !== 'seller' || (order.fulfillment !== 'SHIPPING' && !cod)) {
      throw conflict('payment.errors.invalidTransition');
    }
    const config = getMarketConfig(market);
    // Kapıda ödemede kurye tahsil edeceği tutarı bilmeli: yalnızca platform kodu ve anlaşmalı
    // kapıda ödeme firması.
    if (
      !config.shipping.carriers.includes(input.carrier) ||
      (cod &&
        (input.mode !== 'PLATFORM' || !config.cashOnDelivery.carriers.includes(input.carrier)))
    ) {
      throw conflict('payment.errors.carrierUnavailable');
    }
    const db = this.databases.db(market);
    const existing = await db.shipment.findUnique({
      where: { orderId_kind: { orderId: order.id, kind: 'OUTBOUND' } },
    });
    if (existing) {
      if (existing.mode !== input.mode || existing.carrier !== input.carrier) {
        throw conflict('payment.errors.invalidTransition');
      }
      return this.view(market, order.id, now);
    }
    if (order.status !== (cod ? 'AWAITING_SHIPMENT' : 'PAID')) {
      throw conflict('payment.errors.invalidTransition');
    }

    if (input.mode === 'MANUAL') {
      await this.create(market, {
        orderId: order.id,
        carrier: input.carrier,
        mode: 'MANUAL',
        status: 'ACCEPTED',
        trackingNumber: input.trackingNumber,
      });
      await this.transitions.apply(market, order.id, 'shipped', {
        actor: 'SELLER',
        actorId: auth.userId,
        meta,
        now,
        metadata: { carrier: input.carrier, trackingNumber: input.trackingNumber, mode: 'MANUAL' },
      });
      return this.view(market, order.id, now);
    }

    // Teslim noktası seçilmişse gönderi o firmayla gider.
    const recipient = this.recipient(market, order);
    const carrier = recipient.carrier ?? input.carrier;
    const result = await this.carriers.for(market).createShipment({
      market,
      orderId: order.id,
      carrier,
      parcelSize: (order.parcelSize ?? 'M') as ParcelSize,
      ...(cod
        ? {
            cashOnDelivery: {
              amountMinor: Number(order.buyerTotalMinor),
              currency: order.currency,
            },
          }
        : {}),
      recipient,
      idempotencyKey: order.id,
    });
    await this.create(market, {
      orderId: order.id,
      carrier,
      mode: 'PLATFORM',
      status: 'CREATED',
      shipmentCode: result.shipmentCode,
      trackingNumber: result.trackingNumber,
      labelUrl: result.labelUrl ?? null,
      providerRef: result.providerRef,
    });
    return this.view(market, order.id, now);
  }

  /**
   * Takip hareketini işler (webhook veya sorgu): hareket kaydı tekil, gönderi durumu yalnızca
   * ileri gider. Kargo teslim aldıysa sipariş kargolandı, teslim edildiyse teslim edildi olur.
   */
  async applyUpdate(market: Market, shipment: Shipment, update: TrackingUpdate): Promise<void> {
    const db = this.databases.db(market);
    const known = await db.shipmentEvent.findUnique({
      where: { shipmentId_eventKey: { shipmentId: shipment.id, eventKey: update.key } },
    });
    if (!known) {
      try {
        await db.shipmentEvent.create({
          data: {
            shipmentId: shipment.id,
            status: update.status,
            eventKey: update.key,
            occurredAt: update.occurredAt,
            location: update.location?.slice(0, 120) ?? null,
          },
        });
      } catch (error) {
        if ((error as { code?: unknown }).code !== 'P2002') throw error;
      }
    }
    if (RANK[update.status] > RANK[shipment.status]) {
      await db.shipment.updateMany({
        where: { id: shipment.id, status: shipment.status },
        data: { status: update.status },
      });
    }
    // İade gönderisi siparişin durumunu değil uyuşmazlığı ilerletir (Faz 7b, ADR-0045).
    if (shipment.kind === 'RETURN') {
      await this.disputes.returnTracked(market, shipment, update.status, update.occurredAt);
      return;
    }
    const order = await db.order.findUniqueOrThrow({ where: { id: shipment.orderId } });
    const metadata = { carrier: shipment.carrier, trackingNumber: shipment.trackingNumber };
    const cod = order.fulfillment === 'CASH_ON_DELIVERY';
    const waiting = order.status === 'PAID' || order.status === 'AWAITING_SHIPMENT';
    if (waiting && update.status !== 'RETURNED') {
      await this.transitions.apply(market, order.id, 'shipped', {
        actor: 'SYSTEM',
        metadata,
        now: update.occurredAt,
      });
    }
    if (update.status === 'DELIVERED') {
      const current = await db.order.findUniqueOrThrow({ where: { id: order.id } });
      if (current.status === 'SHIPPED') {
        // Kapıda ödemede teslim = alıcı kontrol edip ödedi (ADR-0033).
        await this.transitions.apply(market, order.id, cod ? 'codCollected' : 'delivered', {
          actor: 'SYSTEM',
          metadata,
        });
      }
    }
    if (update.status === 'RETURNED' && cod) {
      const current = await db.order.findUniqueOrThrow({ where: { id: order.id } });
      // Alıcı ürünü kontrol edip almadı: gönderi satıcıya döner (dönüş kargosu satıcıda).
      if (current.status === 'SHIPPED') {
        await this.transitions.apply(market, order.id, 'codRefused', { actor: 'SYSTEM', metadata });
      }
    }
  }

  /**
   * Elle girilen takip numaralarını kargo firmasından sorgular (tarama). Hata bir gönderiyi
   * atlar, diğerlerini durdurmaz.
   */
  async poll(market: Market, now = new Date()): Promise<number> {
    const db = this.databases.db(market);
    const minutes = getMarketConfig(market).shipping.trackingPollMinutes;
    const before = new Date(now.getTime() - minutes * 60_000);
    const due = await db.shipment.findMany({
      where: {
        mode: 'MANUAL',
        status: { in: ['ACCEPTED', 'IN_TRANSIT'] },
        OR: [{ lastPolledAt: null }, { lastPolledAt: { lt: before } }],
      },
      orderBy: { lastPolledAt: 'asc' },
      take: POLL_BATCH,
    });
    const provider = this.carriers.for(market);
    for (const shipment of due) {
      try {
        const updates = await provider.track({
          market,
          carrier: shipment.carrier as never,
          trackingNumber: shipment.trackingNumber ?? '',
        });
        await db.shipment.update({ where: { id: shipment.id }, data: { lastPolledAt: now } });
        let current = shipment;
        for (const update of [...updates].sort(
          (a, b) => a.occurredAt.getTime() - b.occurredAt.getTime(),
        )) {
          await this.applyUpdate(market, current, update);
          current = await db.shipment.findUniqueOrThrow({ where: { id: shipment.id } });
        }
      } catch (error) {
        this.logger.warn(`Takip sorgusu başarısız (${shipment.id}): ${String(error)}`);
      }
    }
    return due.length;
  }

  private recipient(market: Market, order: Order): DeliveryAddress {
    if (!order.deliveryAddressEnc) throw conflict('payment.errors.invalidTransition');
    return JSON.parse(this.pii.decrypt(market, order.deliveryAddressEnc)) as DeliveryAddress;
  }

  private async create(
    market: Market,
    data: Parameters<ReturnType<DatabaseRouter['db']>['shipment']['create']>[0]['data'],
  ) {
    try {
      await this.databases.db(market).shipment.create({ data });
    } catch (error) {
      // Aynı anda gelen ikinci istek veya başka siparişte kullanılan takip numarası.
      if ((error as { code?: unknown }).code === 'P2002') {
        throw conflict('payment.errors.invalidTransition');
      }
      throw error;
    }
  }

  private async view(market: Market, orderId: string, now: Date) {
    const db = this.databases.db(market);
    const [order, shipment] = await Promise.all([
      db.order.findUniqueOrThrow({ where: { id: orderId } }),
      db.shipment.findUniqueOrThrow({
        where: { orderId_kind: { orderId, kind: 'OUTBOUND' } },
      }),
    ]);
    return {
      order: orderSummary(market, order, 'seller', now),
      shipment: {
        carrier: shipment.carrier,
        mode: shipment.mode,
        status: shipment.status,
        shipmentCode: shipment.shipmentCode,
        trackingNumber: shipment.trackingNumber,
        labelUrl: shipment.labelUrl,
      },
    };
  }
}
