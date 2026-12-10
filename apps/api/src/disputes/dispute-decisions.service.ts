import { getMarketConfig, type Carrier, type ParcelSize } from '@argus/config';
import type { Market } from '@argus/types';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { Dispute, DisputeOutcome, Order } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { splitSettlement, type OrderEvent } from '../orders/order-machine.js';
import { OrderNotifier } from '../orders/order-notifier.service.js';
import { OrderTransitions } from '../orders/order-transitions.service.js';
import { CarrierProviders, type DeliveryAddress } from '../shipping/carrier.provider.js';
import {
  chargeSeller,
  HANDED_OVER,
  moveDispute,
  outboundShipped,
  parcelCost,
} from './dispute-money.js';

const BATCH = 100;

export interface DecisionInput {
  readonly outcome: Exclude<DisputeOutcome, 'WITHDRAWN'>;
  /** Kısmi iadede alıcıya iade edilecek brüt tutar (iade kargo bedelleri bundan düşülür). */
  readonly refundMinor?: bigint;
  /** Satıcıya dönen ürün alıcıya yeniden gönderilsin. */
  readonly sendBack: boolean;
}

/** Karar formunun sınırları: hakem bunları görerek karar verir. */
export interface DecisionCosts {
  /** İade kargosu kargo firmasına verildiyse bedeli (yoksa 0). */
  readonly returnMinor: bigint;
  /** Ürünü alıcıya yeniden gönderme bedeli. */
  readonly sendBackMinor: bigint;
  /** Ürün iadeyle satıcıya ulaştı: alıcıya geri gönderilebilir. */
  readonly canSendBack: boolean;
  /** Kısmi iadenin üst sınırı: kalan tutar gidiş kargosunu karşılamalı. */
  readonly maxRefundMinor: bigint;
  readonly totalMinor: bigint;
}

export interface DecisionActor {
  readonly actor: 'STAFF' | 'SYSTEM';
  readonly actorId?: string;
  readonly actorMarket?: Market;
  readonly meta?: RequestMeta;
}

const invalid = (key: 'dispute.errors.invalidSettlement' | 'dispute.errors.returnCostUncovered') =>
  new AppException(key, HttpStatus.UNPROCESSABLE_ENTITY);

/**
 * Hakem kararının para tarafı (Faz 7c, ADR-0046). Karar itiraz süresi bitince (zamanlayıcı) veya
 * itirazdaki karar hemen uygulanır.
 *
 * - Tam iade: satıcı haksız; gidiş kargosu ve iade kargosu bedeli satıcıdan.
 * - Kısmi iade: emanet hakemin bölüşümüyle (kargo önce, komisyon kalana oranla). İade kargosu ve
 *   ürünü alıcıya geri gönderme bedeli alıcının iadesinden düşer.
 * - Satıcı lehine: alıcıdan alınacak kargo bedeli varsa seçilemez (proje sahibinin kararı,
 *   10.12.2026: hakem bedeli kısmi iadeyle dengeler).
 * - Hesap geri alma bildiriminde (sipariş tamamlanmış, kazanç bekletiliyor) aynı seçenekler;
 *   satıcı lehine kararda bekletme kalkar.
 */
@Injectable()
export class DisputeDecisionsService {
  private readonly logger = new Logger(DisputeDecisionsService.name);

  constructor(
    private readonly databases: DatabaseRouter,
    private readonly transitions: OrderTransitions,
    private readonly notifier: OrderNotifier,
    @Inject(CarrierProviders) private readonly carriers: CarrierProviders,
    private readonly pii: PiiCrypto,
  ) {}

  async costs(market: Market, order: Order): Promise<DecisionCosts> {
    const shipment = await this.databases.db(market).shipment.findUnique({
      where: { orderId_kind: { orderId: order.id, kind: 'RETURN' } },
    });
    const parcel = parcelCost(market, order);
    return {
      returnMinor: shipment && HANDED_OVER.includes(shipment.status) ? parcel : 0n,
      sendBackMinor: parcel,
      canSendBack: shipment?.status === 'DELIVERED',
      maxRefundMinor: order.buyerTotalMinor - (order.shippingMinor > 0n ? order.shippingMinor : 1n),
      totalMinor: order.buyerTotalMinor,
    };
  }

  /** Kararı doğrular; alıcıdan alınacak kargo bedelini döner. */
  async validate(market: Market, order: Order, input: DecisionInput): Promise<bigint> {
    const costs = await this.costs(market, order);
    if (input.sendBack && (!costs.canSendBack || input.outcome === 'FULL_REFUND')) {
      throw invalid('dispute.errors.invalidSettlement');
    }
    const buyerShipping = costs.returnMinor + (input.sendBack ? costs.sendBackMinor : 0n);
    if (input.outcome === 'SELLER_FAVOR' && buyerShipping > 0n) {
      throw invalid('dispute.errors.returnCostUncovered');
    }
    if (input.outcome === 'PARTIAL_REFUND') {
      const split =
        input.refundMinor === undefined
          ? null
          : splitSettlement(order, {
              refundMinor: input.refundMinor,
              buyerShippingMinor: buyerShipping,
            });
      if (!split) throw invalid('dispute.errors.invalidSettlement');
    }
    return buyerShipping;
  }

  /**
   * Kaydedilmiş kararı uygular (`DECIDED` → `RESOLVED`): sipariş geçişi, defter, kuruluş komutu ve
   * uyuşmazlık aynı işlemde. Ürün alıcıya geri gönderilecekse gönderi kodu işlemden sonra açılır.
   */
  async apply(market: Market, dispute: Dispute, by: DecisionActor, now = new Date()) {
    const db = this.databases.db(market);
    const order = await db.order.findUniqueOrThrow({ where: { id: dispute.orderId } });
    const outcome = dispute.decisionOutcome;
    if (dispute.status !== 'DECIDED' || !outcome || outcome === 'WITHDRAWN') {
      throw new AppException('payment.errors.invalidTransition', HttpStatus.CONFLICT);
    }
    const recovery = order.status === 'COMPLETED';
    const costs = await this.costs(market, order);
    const context = {
      actor: by.actor,
      ...(by.actorId ? { actorId: by.actorId } : {}),
      ...(by.meta ? { meta: by.meta } : {}),
      now,
      metadata: {
        dispute: dispute.id,
        outcome,
        ...(by.actorMarket && by.actorMarket !== market ? { actorMarket: by.actorMarket } : {}),
      },
    };
    const resolved = { status: 'RESOLVED' as const, outcome, resolvedAt: now };

    if (outcome === 'FULL_REFUND') {
      const outbound =
        !recovery && order.shippingMinor > 0n && (await outboundShipped(db, order))
          ? order.shippingMinor
          : 0n;
      const event: OrderEvent = recovery ? 'recoveryRefunded' : 'disputeRefunded';
      await this.transitions.apply(market, order.id, event, {
        ...context,
        within: async (tx, current) => {
          await moveDispute(tx, dispute, 'DECIDED', {
            ...resolved,
            refundMinor: current.buyerTotalMinor,
            returnShippingMinor: costs.returnMinor || null,
            returnShippingParty: costs.returnMinor ? 'SELLER' : null,
            outboundShippingMinor: outbound || null,
          });
          await chargeSeller(tx, current, dispute, 'returnShipping', costs.returnMinor);
          await chargeSeller(tx, current, dispute, 'outboundShipping', outbound);
        },
      });
      return;
    }

    if (outcome === 'PARTIAL_REFUND') {
      const buyerShipping =
        costs.returnMinor + (dispute.decisionSendBack ? costs.sendBackMinor : 0n);
      const refund = dispute.decisionRefundMinor ?? 0n;
      await this.transitions.apply(
        market,
        order.id,
        recovery ? 'recoverySettled' : 'disputeSettled',
        {
          ...context,
          settlement: { refundMinor: refund, buyerShippingMinor: buyerShipping },
          within: async (tx) => {
            await moveDispute(tx, dispute, 'DECIDED', {
              ...resolved,
              refundMinor: refund - buyerShipping,
              returnShippingMinor: buyerShipping || null,
              returnShippingParty: buyerShipping ? 'BUYER' : null,
            });
          },
        },
      );
      if (dispute.decisionSendBack) await this.sendBack(market, order);
      return;
    }

    // Satıcı lehine.
    if (!recovery) {
      await this.transitions.apply(market, order.id, 'disputeRejected', {
        ...context,
        within: async (tx) => {
          await moveDispute(tx, dispute, 'DECIDED', resolved);
        },
      });
      return;
    }
    // Hesap geri alma bildirimi haksız: bekletme kalkar, kazanç bırakma taramasıyla geçer.
    await db.$transaction(async (tx) => {
      await moveDispute(tx, dispute, 'DECIDED', resolved);
      await tx.order.updateMany({
        where: { id: order.id, payoutReleasedAt: null },
        data: { payoutHeldAt: null },
      });
      await tx.orderEvent.create({
        data: {
          orderId: order.id,
          event: 'recoveryRejected',
          from: order.status,
          to: order.status,
          actor: by.actor,
          actorId: by.actorId ?? null,
          ip: by.meta?.ip ?? null,
          userAgent: by.meta?.userAgent ?? null,
          metadata: context.metadata,
        },
      });
    });
    await this.notifier.transition(market, order, 'disputeRejected', by.actor);
  }

  /** İtiraz süresi dolan kararları uygular. */
  async sweep(market: Market, now = new Date()): Promise<number> {
    const due = await this.databases.db(market).dispute.findMany({
      where: { status: 'DECIDED', appealDeadline: { lte: now } },
      orderBy: { appealDeadline: 'asc' },
      take: BATCH,
    });
    let applied = 0;
    for (const dispute of due) {
      try {
        await this.apply(market, dispute, { actor: 'SYSTEM' }, now);
        applied += 1;
      } catch (error) {
        this.logger.warn(`Hakem kararı uygulanamadı (${dispute.id}): ${String(error)}`);
      }
    }
    return applied;
  }

  /**
   * Satıcıya dönen ürün alıcının teslim adresine yeniden gönderilir: satıcı platform koduyla
   * kargolar (alıcının adresini görmez). Kod açılamazsa günlüğe yazılır; hakem panelden görür.
   */
  private async sendBack(market: Market, order: Order) {
    const db = this.databases.db(market);
    try {
      if (!order.deliveryAddressEnc) throw new Error('teslim adresi yok');
      const recipient = JSON.parse(
        this.pii.decrypt(market, order.deliveryAddressEnc),
      ) as DeliveryAddress;
      const outbound = await db.shipment.findUnique({
        where: { orderId_kind: { orderId: order.id, kind: 'OUTBOUND' } },
      });
      const carrier = (recipient.carrier ??
        outbound?.carrier ??
        getMarketConfig(market).shipping.carriers[0]) as Carrier;
      const result = await this.carriers.for(market).createShipment({
        market,
        orderId: order.id,
        carrier,
        parcelSize: (order.parcelSize ?? 'M') as ParcelSize,
        recipient,
        idempotencyKey: `redelivery:${order.id}`,
      });
      await db.shipment.create({
        data: {
          orderId: order.id,
          kind: 'REDELIVERY',
          carrier,
          mode: 'PLATFORM',
          status: 'CREATED',
          shipmentCode: result.shipmentCode,
          trackingNumber: result.trackingNumber,
          labelUrl: result.labelUrl ?? null,
          providerRef: result.providerRef,
        },
      });
    } catch (error) {
      if ((error as { code?: unknown }).code === 'P2002') return;
      this.logger.error(`Yeniden gönderim kodu açılamadı (${order.id}): ${String(error)}`);
    }
  }
}
