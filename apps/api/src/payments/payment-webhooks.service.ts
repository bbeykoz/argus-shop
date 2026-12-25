import type { Market } from '@argus/types';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AppException } from '../common/app.exception.js';
import type { GroupPayment, Payment } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { account, ledger } from '../ledger/ledger.js';
import { OrderTransitions } from '../orders/order-transitions.service.js';
import { fulfillPurchase } from '../promotions/promotion-settlement.js';
import { fulfillStorePurchase } from '../stores/store-settlement.js';
import { PaymentCommandsQueue } from './payment-commands.queue.js';
import { PaymentProviders, WebhookSignatureError, type ProviderEvent } from './payment.provider.js';

/** Hatasız ama işlenmemiş olay bu süre içinde "işleniyor" sayılır. */
const IN_FLIGHT_MS = 60_000;

const isUniqueViolation = (error: unknown) =>
  (error as { code?: unknown } | null)?.code === 'P2002';

export interface WebhookResult {
  readonly duplicate: boolean;
}

/**
 * Kuruluş bildirimleri (ADR-0031). Sıra:
 * 1. İmza doğrulanır (geçersizse 400; olay kaydedilmez).
 * 2. Olay, (kuruluş, olay kimliği) anahtarıyla kutuya yazılır; işlenmişse tekrar işlenmez.
 * 3. İşlenir; hata olursa kaydedilir ve 500 döner (kuruluş yeniden gönderir).
 */
@Injectable()
export class PaymentWebhooksService {
  private readonly logger = new Logger(PaymentWebhooksService.name);

  constructor(
    private readonly databases: DatabaseRouter,
    private readonly providers: PaymentProviders,
    private readonly transitions: OrderTransitions,
    private readonly commands: PaymentCommandsQueue,
  ) {}

  async handle(
    market: Market,
    providerName: string,
    headers: Readonly<Record<string, string | string[] | undefined>>,
    rawBody: Buffer | undefined,
  ): Promise<WebhookResult> {
    const provider = this.providers.for(market);
    if (provider.name !== providerName) {
      throw new AppException('common.errors.notFound', HttpStatus.NOT_FOUND);
    }
    let event: ProviderEvent;
    try {
      event = provider.webhook({ market, headers, rawBody: rawBody ?? Buffer.alloc(0) });
    } catch (error) {
      if (!(error instanceof WebhookSignatureError)) throw error;
      this.logger.warn(`Geçersiz kuruluş bildirimi (${market}): ${error.message}`);
      throw new AppException('payment.errors.webhookRejected', HttpStatus.BAD_REQUEST);
    }

    const db = this.databases.db(market);
    const key = { provider_eventId: { provider: provider.name, eventId: event.id } };
    try {
      await db.paymentWebhookEvent.create({
        data: {
          provider: provider.name,
          eventId: event.id,
          type: event.type,
          payload: event as object,
        },
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const existing = await db.paymentWebhookEvent.findUnique({ where: key });
      if (existing?.processedAt) return { duplicate: true };
      // Aynı olay şu an başka bir istekte işleniyor: kuruluş sonra yeniden gönderir.
      if (existing && !existing.error && Date.now() - existing.createdAt.getTime() < IN_FLIGHT_MS) {
        throw new AppException('payment.errors.conflict', HttpStatus.CONFLICT);
      }
    }
    try {
      await this.process(market, event);
      await db.paymentWebhookEvent.update({
        where: key,
        data: { processedAt: new Date(), error: null },
      });
      return { duplicate: false };
    } catch (error) {
      await db.paymentWebhookEvent.update({
        where: key,
        data: { error: String(error).slice(0, 500) },
      });
      throw error;
    }
  }

  private async process(market: Market, event: ProviderEvent): Promise<void> {
    const db = this.databases.db(market);
    switch (event.type) {
      case 'payment.succeeded': {
        const payment = await db.payment.findUnique({ where: { sessionRef: event.sessionRef } });
        if (!payment) {
          const basket = await db.groupPayment.findUnique({
            where: { sessionRef: event.sessionRef },
          });
          await (basket ? this.basketPaid(market, basket, event) : this.directPaid(market, event));
          return;
        }
        if (
          BigInt(event.amount.amountMinor) !== payment.amountMinor ||
          event.amount.currency !== payment.currency
        ) {
          // Tutar uyuşmazlığı: sipariş ödenmiş sayılmaz, elle inceleme (mutabakat alarmı).
          throw new Error(`Ödeme tutarı uyuşmuyor: ${payment.id}`);
        }
        await this.settle(market, payment, event, event.itemRef);
        return;
      }
      case 'payment.failed': {
        const basket = await db.groupPayment.findUnique({
          where: { sessionRef: event.sessionRef },
        });
        if (basket) {
          const failed = { status: 'FAILED' as const, failureCode: event.code.slice(0, 60) };
          await db.groupPayment.updateMany({
            where: { id: basket.id, status: 'PENDING' },
            data: failed,
          });
          await db.payment.updateMany({
            where: { groupPaymentId: basket.id, status: 'PENDING' },
            data: failed,
          });
          return;
        }
        await db.payment.updateMany({
          where: { sessionRef: event.sessionRef, status: 'PENDING' },
          data: { status: 'FAILED', failureCode: event.code.slice(0, 60) },
        });
        await db.promotionPurchase.updateMany({
          where: { sessionRef: event.sessionRef, status: 'PENDING' },
          data: { status: 'FAILED', failureCode: event.code.slice(0, 60) },
        });
        await db.storePurchase.updateMany({
          where: { sessionRef: event.sessionRef, status: 'PENDING' },
          data: { status: 'FAILED', failureCode: event.code.slice(0, 60) },
        });
        return;
      }
      case 'subMerchant.updated':
        await db.subMerchant.updateMany({
          where: { providerRef: event.providerRef },
          data: { status: event.status, reason: event.reason?.slice(0, 200) ?? null },
        });
        return;
    }
  }

  /** Tahsil edilen payı siparişe işler; sipariş artık ödeme beklemiyorsa pay iade edilir. */
  private async settle(
    market: Market,
    payment: Payment,
    event: Extract<ProviderEvent, { type: 'payment.succeeded' }>,
    itemRef: string,
  ): Promise<void> {
    const db = this.databases.db(market);
    await db.payment.updateMany({
      where: { id: payment.id, status: { not: 'SUCCEEDED' } },
      data: { status: 'SUCCEEDED', providerRef: event.providerRef, itemRef },
    });
    const order = await db.order.findUniqueOrThrow({ where: { id: payment.orderId } });
    if (order.status === 'PENDING_PAYMENT') {
      const { replayed } = await this.transitions.apply(market, order.id, 'paid', {
        actor: 'PROVIDER',
        metadata: { paymentId: payment.id, eventId: event.id },
      });
      if (!replayed) return;
      // Okuma ile geçiş arasında başka bir oturumun bildirimi siparişi ödedi: aşağıda ayrılır.
    }
    const paidByThis = await db.orderEvent.findFirst({
      where: { orderId: order.id, event: 'paid' },
    });
    const metadata = paidByThis?.metadata as { paymentId?: string } | undefined;
    if (metadata?.paymentId === payment.id) return;
    await this.refundLate(market, { ...payment, providerRef: event.providerRef });
  }

  /**
   * Sepet ödemesi (ADR-0100): her pay kendi siparişine ayrı işlenir. Bir siparişteki hata ötekileri
   * engellemez; hata sonda atılır, kuruluş yeniden gönderince yalnızca eksik paylar tamamlanır.
   */
  private async basketPaid(
    market: Market,
    basket: GroupPayment,
    event: Extract<ProviderEvent, { type: 'payment.succeeded' }>,
  ): Promise<void> {
    const db = this.databases.db(market);
    if (
      BigInt(event.amount.amountMinor) !== basket.amountMinor ||
      event.amount.currency !== basket.currency
    ) {
      throw new Error(`Sepet ödemesi tutarı uyuşmuyor: ${basket.id}`);
    }
    await db.groupPayment.updateMany({
      where: { id: basket.id, status: { not: 'SUCCEEDED' } },
      data: { status: 'SUCCEEDED', providerRef: event.providerRef, paidAt: new Date() },
    });
    const shares = await db.payment.findMany({
      where: { groupPaymentId: basket.id },
      orderBy: { id: 'asc' },
    });
    const itemRefs = new Map(event.items?.map((item) => [item.paymentId, item.itemRef]));
    const errors: unknown[] = [];
    for (const share of shares) {
      try {
        const itemRef = itemRefs.get(share.id);
        if (!itemRef) throw new Error(`Sepet kaleminin kuruluş kimliği yok: ${share.id}`);
        await this.settle(market, share, event, itemRef);
      } catch (error) {
        this.logger.error(`Sepet payı işlenemedi (${share.id}): ${String(error)}`);
        errors.push(error);
      }
    }
    if (errors.length > 0) throw errors[0];
  }

  /**
   * Emanetsiz kart ödemesi: doping (ADR-0056) veya mağaza aboneliği (ADR-0057). Reddedilmiş
   * görünen alım sonradan başarılı bildirilirse yine kesinleşir: para alınmıştır, hizmet verilir.
   */
  private async directPaid(
    market: Market,
    event: Extract<ProviderEvent, { type: 'payment.succeeded' }>,
  ): Promise<void> {
    const db = this.databases.db(market);
    const where = { sessionRef: event.sessionRef };
    const sameAmount = (purchase: { amountMinor: bigint; currency: string }) =>
      BigInt(event.amount.amountMinor) === purchase.amountMinor &&
      event.amount.currency === purchase.currency;
    const promotion = await db.promotionPurchase.findUnique({ where });
    if (promotion) {
      if (!sameAmount(promotion)) {
        throw new Error(`Doping ödemesi tutarı uyuşmuyor: ${promotion.id}`);
      }
      await db.$transaction((tx) => fulfillPurchase(tx, promotion, new Date(), event.providerRef));
      return;
    }
    const subscription = await db.storePurchase.findUnique({ where });
    if (!subscription) throw new Error(`Bilinmeyen ödeme oturumu: ${event.sessionRef}`);
    if (!sameAmount(subscription)) {
      throw new Error(`Abonelik ödemesi tutarı uyuşmuyor: ${subscription.id}`);
    }
    await db.$transaction((tx) =>
      fulfillStorePurchase(tx, subscription, new Date(), event.providerRef),
    );
  }

  /**
   * Sipariş düştükten (ödeme süresi) veya başka ödemeyle ödendikten sonra gelen ödeme: defterde
   * bloke ve iade olarak yazılır, iade komutu verilir. Alıcı iki kez ödemiş olmaz.
   */
  private async refundLate(market: Market, payment: Payment): Promise<void> {
    this.logger.warn(`Geç veya çift ödeme iade ediliyor: ${payment.id}`);
    const command = await this.databases.db(market).$transaction(async (tx) => {
      await tx.payment.update({ where: { id: payment.id }, data: { late: true } });
      const base = { currency: payment.currency, orderId: payment.orderId };
      await ledger.post(tx, {
        ...base,
        kind: 'payment.lateHold',
        idempotencyKey: `payment:${payment.id}:late-hold`,
        lines: [
          { account: account.buyerPayments, amountMinor: -payment.amountMinor },
          { account: account.escrow, amountMinor: payment.amountMinor },
        ],
      });
      await ledger.post(tx, {
        ...base,
        kind: 'payment.lateRefund',
        idempotencyKey: `payment:${payment.id}:late-refund`,
        lines: [
          { account: account.escrow, amountMinor: -payment.amountMinor },
          { account: account.refunds, amountMinor: payment.amountMinor },
        ],
      });
      const existing = await tx.paymentCommand.findUnique({
        where: { paymentId_type: { paymentId: payment.id, type: 'REFUND' } },
      });
      return (
        existing ??
        tx.paymentCommand.create({
          data: {
            orderId: payment.orderId,
            paymentId: payment.id,
            type: 'REFUND',
            amountMinor: payment.amountMinor,
            currency: payment.currency,
          },
        })
      );
    });
    await this.commands.enqueue(market, command.id);
  }
}
