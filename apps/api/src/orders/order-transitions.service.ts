import { getMarketConfig } from '@argus/config';
import type { Market } from '@argus/types';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AppException } from '../common/app.exception.js';
import { releaseStock, sellStock } from '../digital/code-stock.js';
import type { RequestMeta } from '../common/request-meta.js';
import type { ListingStatus, Order, OrderActor, Prisma } from '../generated/prisma/client.js';
import { DatabaseRouter, type Database } from '../infra/database-router.js';
import { ledger } from '../ledger/ledger.js';
import { PaymentCommandsQueue } from '../payments/payment-commands.queue.js';
import { ORDER_RULES, type OrderEvent } from './order-machine.js';
import { OrderNotifier } from './order-notifier.service.js';

export interface TransitionContext {
  readonly actor: OrderActor;
  /** BUYER / SELLER / STAFF için kullanıcı kimliği (UUID). */
  readonly actorId?: string;
  readonly meta?: RequestMeta;
  readonly now?: Date;
  /** Olay kaydına yazılır (ör. kargo takip numarası, sağlayıcı olay kimliği). */
  readonly metadata?: Record<string, unknown>;
  /** Geçişle aynı işlemde yazılan sipariş alanları (ör. elle teslim notu ve kanıtı). */
  readonly data?: Prisma.OrderUpdateManyMutationInput;
}

export interface TransitionResult {
  readonly order: Order;
  /** Aynı olay daha önce uygulanmıştı: hiçbir şey değişmedi (tekrar güvenli). */
  readonly replayed: boolean;
}

type Tx = Parameters<Parameters<Database['$transaction']>[0]>[0];

/**
 * Rezerve ilanı siparişin sonucuna göre bırakır (ADR-0032). İlan bu arada başka duruma
 * geçmişse (ör. moderasyon) dokunulmaz.
 */
async function settleListing(
  tx: Tx,
  order: Order,
  mode: 'sold' | 'release',
  now: Date,
  actorId: string | undefined,
): Promise<void> {
  const listing = await tx.listing.findUnique({
    where: { id: order.listingId },
    select: { status: true, expiresAt: true },
  });
  if (listing?.status !== 'RESERVED') return;
  const to: ListingStatus =
    mode === 'sold' ? 'SOLD' : listing.expiresAt && listing.expiresAt > now ? 'ACTIVE' : 'EXPIRED';
  const { count } = await tx.listing.updateMany({
    where: { id: order.listingId, status: 'RESERVED' },
    data: { status: to, ...(to === 'SOLD' ? { soldAt: now } : {}) },
  });
  if (count === 0) return;
  await tx.listingEvent.create({
    data: {
      listingId: order.listingId,
      fromStatus: 'RESERVED',
      toStatus: to,
      actorId: actorId ?? null,
      reason: `order:${order.id}`,
    },
  });
}

const notFound = () => new AppException('payment.errors.orderNotFound', HttpStatus.NOT_FOUND);

/**
 * Sipariş durum geçişleri (ADR-0030): yetki, zaman koşulu, iyimser kilit, defter kaydı ve olay
 * (denetim) kaydı tek veritabanı işleminde. Aynı olay ikinci kez gelirse (webhook tekrarı, çift
 * tıklama) değişiklik yapılmadan mevcut sipariş döner.
 */
@Injectable()
export class OrderTransitions {
  private readonly logger = new Logger(OrderTransitions.name);

  constructor(
    private readonly databases: DatabaseRouter,
    private readonly commands: PaymentCommandsQueue,
    private readonly notifier: OrderNotifier,
  ) {}

  async apply(
    market: Market,
    orderId: string,
    event: OrderEvent,
    context: TransitionContext,
  ): Promise<TransitionResult> {
    const rule = ORDER_RULES[event];
    const now = context.now ?? new Date();
    const config = getMarketConfig(market);
    const created: string[] = [];
    const result = await this.databases.db(market).$transaction(async (tx) => {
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
        digital: config.digital,
        timeZone: config.timeZone,
      });
      const { count } = await tx.order.updateMany({
        where: { id: order.id, status: order.status, version: order.version },
        data: { ...context.data, ...effects, status: rule.to, version: { increment: 1 } },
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
      if (rule.command) {
        // Komut başarılı ödemeye bağlıdır; ödemesiz sipariş (ör. kapıda ödeme) komut üretmez.
        const payment = await tx.payment.findFirst({
          where: { orderId: order.id, status: 'SUCCEEDED', late: false },
        });
        if (payment) {
          const command = await tx.paymentCommand.create({
            data: {
              orderId: order.id,
              paymentId: payment.id,
              type: rule.command,
              amountMinor: rule.command === 'REFUND' ? order.buyerTotalMinor : order.sellerNetMinor,
              currency: order.currency,
            },
          });
          created.push(command.id);
        }
      }
      if (rule.listing) await settleListing(tx, order, rule.listing, now, context.actorId);
      const digital = order.fulfillment === 'DIGITAL';
      if (digital && rule.stock === 'release') await releaseStock(tx, order);
      if (digital && rule.stock === 'sell') {
        // Anında teslimde ayrılan kodların hepsi satılmalı; eksikse teslim sayılmaz.
        const sold = await sellStock(tx, order, now, context.actorId ?? null);
        if (order.digitalDelivery === 'INSTANT' && sold !== order.quantity) {
          throw new AppException('digital.errors.outOfStock', HttpStatus.CONFLICT);
        }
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
    // İşlem kaydedildikten sonra: kuyruğa yazılamasa da kayıt veritabanında, tarama dener.
    for (const id of created) await this.commands.enqueue(market, id);
    // Bildirim işlem dışında; hatası geçişi bozmaz. Tekrar gelen olay yeniden bildirmez.
    if (result.replayed) return result;
    await this.notifier.transition(market, result.order, event, context.actor);
    const next = rule.next?.(result.order);
    if (!next) return result;
    // Zincir olayı ayrı işlemde: başarısız olursa ilk geçiş geçerli kalır, zamanlayıcı yeniden
    // dener (ör. ödeme kaydedildi, kod teslimi bir sonraki taramada).
    try {
      return await this.apply(market, orderId, next, { actor: 'SYSTEM', now });
    } catch (error) {
      this.logger.warn(`Zincir olayı uygulanamadı (${next} ${orderId}): ${String(error)}`);
      return result;
    }
  }
}
