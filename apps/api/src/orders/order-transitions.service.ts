import { getMarketConfig } from '@argus/config';
import type { Market } from '@argus/types';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import { releaseCoupon, RETURNED_STATUSES } from '../coupons/coupon-release.js';
import {
  releaseStock,
  releaseUnits,
  sellStock,
  sellUnits,
  settleListing,
} from '../digital/code-stock.js';
import type { Order, OrderActor, Prisma } from '../generated/prisma/client.js';
import { DatabaseRouter, type Database } from '../infra/database-router.js';
import { ledger } from '../ledger/ledger.js';
import { PaymentCommandsQueue } from '../payments/payment-commands.queue.js';
import {
  ORDER_RULES,
  payoutHoldUntil,
  releaseLines,
  riskPending,
  splitSettlement,
  type OrderEvent,
  type Settlement,
} from './order-machine.js';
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
  /**
   * Geçişle aynı işlemde çalışan ek yazma (ör. uyuşmazlık kaydı). Hata verirse geçiş de geri
   * alınır. Tekrar gelen olayda çağrılmaz.
   */
  readonly within?: (tx: Tx, order: Order) => Promise<void>;
  /** Kısmi iade kararı (`SETTLE` komutlu geçişlerde zorunlu; ADR-0046). */
  readonly settlement?: Settlement;
}

export interface TransitionResult {
  readonly order: Order;
  /** Aynı olay daha önce uygulanmıştı: hiçbir şey değişmedi (tekrar güvenli). */
  readonly replayed: boolean;
}

export type Tx = Parameters<Parameters<Database['$transaction']>[0]>[0];

/** Dolandırıcılık incelemesi yok veya tamamlandı: kazanç bırakılabilir (ADR-0047). */
export const RISK_CLEAR = {
  OR: [{ riskHoldAt: null }, { riskReviewedAt: { not: null } }],
} satisfies Prisma.OrderWhereInput;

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
    let riskHeld = false;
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

      const machine = {
        now,
        payments: config.payments,
        digital: config.digital,
        disputes: config.disputes,
        deposit: config.deposit,
        timeZone: config.timeZone,
        holidays: config.holidays,
      };
      const effects = rule.effects?.(order, machine);
      // Hesap satışında kazanç tamamlanınca bekler: defter kaydı ve kuruluş onayı bırakmada.
      // Dolandırıcılık skoru yüksek siparişte RISK görevlisi onaylayana kadar (ADR-0047).
      const approving = rule.command === 'APPROVE';
      const riskHold = approving && riskPending(order);
      const hold = (approving ? payoutHoldUntil(order, machine) : null) ?? (riskHold ? now : null);
      if (riskHold) riskHeld = true;
      const { count } = await tx.order.updateMany({
        where: { id: order.id, status: order.status, version: order.version },
        data: {
          ...context.data,
          ...effects,
          ...(hold ? { payoutReleaseAt: hold } : {}),
          status: rule.to,
          version: { increment: 1 },
        },
      });
      if (count === 0) throw new AppException('payment.errors.conflict', HttpStatus.CONFLICT);

      // Kupon hakkı ilandan önce kilitlenir: sipariş açılırken de sıra kupon, ilan (kilitlenme olmaz).
      if (order.couponRedemptionId && RETURNED_STATUSES.includes(rule.to)) {
        await releaseCoupon(tx, order.couponRedemptionId, now, config.coupons.returnDays);
      }

      const split =
        rule.command === 'SETTLE' && context.settlement
          ? splitSettlement(order, context.settlement)
          : undefined;
      if (rule.command === 'SETTLE' && !split) {
        throw new AppException('dispute.errors.invalidSettlement', HttpStatus.UNPROCESSABLE_ENTITY);
      }
      const lines = hold ? undefined : rule.ledger?.(order, split ?? undefined);
      if (lines) {
        await ledger.post(tx, {
          kind: `order.${event}`,
          idempotencyKey: `order:${order.id}:${event}`,
          currency: order.currency,
          orderId: order.id,
          lines,
        });
      }
      if (rule.command === 'SETTLE' && split) {
        for (const [type, amount] of [
          ['REFUND', split.buyer],
          ['APPROVE', split.seller],
        ] as const) {
          if (amount <= 0n) continue;
          const command = await this.command(tx, order, type, amount);
          if (command) created.push(command);
        }
      } else if (rule.command && rule.command !== 'SETTLE' && !hold) {
        const command = await this.command(tx, order, rule.command);
        if (command) created.push(command);
      }
      // Stoklu mağaza ürününde ilan rezerve değildir: adet sayaca döner veya satılmış sayılır.
      if (order.stockReserved) {
        // Dolandırıcılık retinde ilan ayrıca kaldırılır; kargolanmamış adet yine satıcıdadır.
        const unshipped = event === 'riskRejected' && order.status === 'PAID';
        if (rule.listing === 'release' || unshipped) await releaseUnits(tx, order);
        if (rule.listing === 'sold') await sellUnits(tx, order, now, context.actorId ?? null);
      } else if (rule.listing) {
        await settleListing(tx, order, rule.listing, now, context.actorId);
      }
      const digital = order.fulfillment === 'DIGITAL';
      if (digital && rule.stock === 'release') await releaseStock(tx, order, now, context.actorId);
      if (digital && rule.stock === 'sell') {
        // Anında teslimde ayrılan kodların hepsi satılmalı; eksikse teslim sayılmaz.
        const sold = await sellStock(tx, order, now, context.actorId ?? null);
        if (order.digitalDelivery === 'INSTANT' && sold !== order.quantity) {
          throw new AppException('digital.errors.outOfStock', HttpStatus.CONFLICT);
        }
      }
      // Ödenen ürün alıcının sepetinden çıkar (ADR-0100); ödenmeyen siparişte satır kalır.
      if (event === 'paid') {
        await tx.cartItem.deleteMany({
          where: {
            userId: order.buyerId,
            listingId: order.listingId,
            variantId: order.variantId ?? '',
          },
        });
      }
      if (context.within) await context.within(tx, order);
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
    if (riskHeld) await this.notifier.riskHeld(market, result.order);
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

  /**
   * Bekletilen kazancı bırakır (ADR-0040): süresi dolmuş, alıcının geri alma bildirimi olmayan
   * tamamlanmış sipariş. Defter kaydı (emanetten satıcıya) ve kuruluşa onay komutu tek işlemde;
   * ikinci çağrı bir şey yapmaz. Bırakıldıysa true.
   */
  async releasePayout(market: Market, orderId: string, now = new Date()): Promise<boolean> {
    let command: string | null = null;
    const released = await this.databases.db(market).$transaction(async (tx) => {
      const order = await tx.order.findUnique({ where: { id: orderId } });
      if (!order) return false;
      const { count } = await tx.order.updateMany({
        where: {
          id: order.id,
          status: 'COMPLETED',
          payoutReleaseAt: { lte: now },
          payoutReleasedAt: null,
          payoutHeldAt: null,
          ...RISK_CLEAR,
        },
        data: { payoutReleasedAt: now },
      });
      if (count === 0) return false;
      await ledger.post(tx, {
        kind: 'order.payoutReleased',
        idempotencyKey: `order:${order.id}:payoutReleased`,
        currency: order.currency,
        orderId: order.id,
        lines: releaseLines(order),
      });
      command = await this.command(tx, order, 'APPROVE');
      await tx.orderEvent.create({
        data: {
          orderId: order.id,
          event: 'payoutReleased',
          from: order.status,
          to: order.status,
          actor: 'SYSTEM',
        },
      });
      return true;
    });
    if (command) await this.commands.enqueue(market, command);
    return released;
  }

  /**
   * Kuruluşa komut (onay veya iade); başarılı ödemesi olmayan sipariş (kapıda ödeme) üretmez.
   * Tutar verilmezse onayda satıcının kazancı, iadede ödenen tutarın tamamı.
   */
  private async command(
    tx: Tx,
    order: Order,
    type: 'APPROVE' | 'REFUND',
    amount?: bigint,
  ): Promise<string | null> {
    const payment = await tx.payment.findFirst({
      where: { orderId: order.id, status: 'SUCCEEDED', late: false },
    });
    if (!payment) return null;
    const command = await tx.paymentCommand.create({
      data: {
        orderId: order.id,
        paymentId: payment.id,
        type,
        amountMinor: amount ?? (type === 'REFUND' ? order.buyerTotalMinor : order.sellerNetMinor),
        currency: order.currency,
      },
    });
    return command.id;
  }
}
