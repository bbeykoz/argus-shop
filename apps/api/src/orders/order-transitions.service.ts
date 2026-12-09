import { getMarketConfig } from '@argus/config';
import type { Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import type { Order, OrderActor } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { ledger } from '../ledger/ledger.js';
import { ORDER_RULES, type OrderEvent } from './order-machine.js';

export interface TransitionContext {
  readonly actor: OrderActor;
  /** BUYER / SELLER / STAFF için kullanıcı kimliği (UUID). */
  readonly actorId?: string;
  readonly meta?: RequestMeta;
  readonly now?: Date;
  /** Olay kaydına yazılır (ör. kargo takip numarası, sağlayıcı olay kimliği). */
  readonly metadata?: Record<string, unknown>;
}

export interface TransitionResult {
  readonly order: Order;
  /** Aynı olay daha önce uygulanmıştı: hiçbir şey değişmedi (tekrar güvenli). */
  readonly replayed: boolean;
}

const notFound = () => new AppException('payment.errors.orderNotFound', HttpStatus.NOT_FOUND);

/**
 * Sipariş durum geçişleri (ADR-0030): yetki, zaman koşulu, iyimser kilit, defter kaydı ve olay
 * (denetim) kaydı tek veritabanı işleminde. Aynı olay ikinci kez gelirse (webhook tekrarı, çift
 * tıklama) değişiklik yapılmadan mevcut sipariş döner.
 */
@Injectable()
export class OrderTransitions {
  constructor(private readonly databases: DatabaseRouter) {}

  async apply(
    market: Market,
    orderId: string,
    event: OrderEvent,
    context: TransitionContext,
  ): Promise<TransitionResult> {
    const rule = ORDER_RULES[event];
    const now = context.now ?? new Date();
    const config = getMarketConfig(market);
    return this.databases.db(market).$transaction(async (tx) => {
      const order = await tx.order.findUnique({ where: { id: orderId } });
      if (!order) throw notFound();
      // Taraf olmayan kullanıcı siparişi hiç görmemiş gibi 404 alır.
      if (context.actor === 'BUYER' && context.actorId !== order.buyerId) throw notFound();
      if (context.actor === 'SELLER' && context.actorId !== order.sellerId) throw notFound();

      if (order.status === rule.to) {
        const previous = await tx.orderEvent.findFirst({ where: { orderId, event } });
        if (previous) return { order, replayed: true };
      }
      if (
        !rule.actors.includes(context.actor) ||
        !rule.from.includes(order.status) ||
        (rule.fulfillments && !rule.fulfillments.includes(order.fulfillment))
      ) {
        throw new AppException('payment.errors.invalidTransition', HttpStatus.CONFLICT);
      }
      const guard = rule.guard?.(order, now);
      if (guard) throw new AppException(guard, HttpStatus.CONFLICT);

      const effects = rule.effects?.(order, {
        now,
        payments: config.payments,
        timeZone: config.timeZone,
      });
      const { count } = await tx.order.updateMany({
        where: { id: order.id, status: order.status, version: order.version },
        data: { ...effects, status: rule.to, version: { increment: 1 } },
      });
      if (count === 0) throw new AppException('payment.errors.conflict', HttpStatus.CONFLICT);

      const lines = rule.ledger?.(order);
      if (lines) {
        await ledger.post(tx, {
          kind: `order.${event}`,
          idempotencyKey: `order:${order.id}:${event}`,
          currency: order.currency,
          orderId: order.id,
          lines,
        });
      }
      await tx.orderEvent.create({
        data: {
          orderId: order.id,
          event,
          from: order.status,
          to: rule.to,
          actor: context.actor,
          actorId: context.actorId ?? null,
          ip: context.meta?.ip ?? null,
          userAgent: context.meta?.userAgent ?? null,
          metadata: (context.metadata ?? {}) as object,
        },
      });
      const updated = await tx.order.findUniqueOrThrow({ where: { id: order.id } });
      return { order: updated, replayed: false };
    });
  }
}
