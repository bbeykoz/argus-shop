import type { MessageKey } from '@argus/i18n';
import { HttpStatus, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import type { Order } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { OrderNotifier } from '../orders/order-notifier.service.js';
import { orderSummary } from '../orders/order-view.js';
import { OrderTransitions } from '../orders/order-transitions.service.js';
import { OrdersService } from '../orders/orders.service.js';
import { DigitalCrypto } from './digital-crypto.service.js';
import { OrderChatService, type ChatViewer } from './order-chat.service.js';

/**
 * Alıcıya gösterilen güvenlik kontrol listesi (metinleri `digital.accountChecklist.*`). Alıcı
 * siparişi onaylamadan önce tamamladığını onaylar.
 */
export const ACCOUNT_CHECKLIST = [
  'password',
  'email',
  'twoFactor',
  'recovery',
  'sessions',
] as const;

/** Satıcının ilettiği hesap bilgileri (şifreli saklanır, yalnızca alıcıya gösterilir). */
export interface AccountCredentials {
  readonly login: string;
  readonly password: string;
  /** Hesaba bağlı e-posta ve şifresi (varsa). */
  readonly email?: string | undefined;
  readonly emailPassword?: string | undefined;
  /** Kurtarma kodları, güvenlik soruları, ek bilgiler. */
  readonly notes?: string | undefined;
}

const fail = (key: MessageKey, status = HttpStatus.CONFLICT) => new AppException(key, status);
const orderNotFound = () => new AppException('payment.errors.orderNotFound', HttpStatus.NOT_FOUND);

/**
 * Oyun hesabı devri (Faz 6d, ADR-0040). Satıcı ödenmiş siparişte hesap bilgilerini şifreli
 * iletir; alıcı her görüntülediğinde kaydedilir, güvenlik kontrol listesini onaylayınca siparişi
 * onaylayabilir (48 saat sonra otomatik onay). Tamamlanınca satıcının kazancı 14 gün emanette
 * bekler; bu sürede alıcı hesabın geri alındığını bildirirse kazanç uyuşmazlık sonuna kadar
 * bırakılmaz (Faz 7).
 */
@Injectable()
export class AccountTransferService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly orders: OrdersService,
    private readonly transitions: OrderTransitions,
    private readonly crypto: DigitalCrypto,
    private readonly notifier: OrderNotifier,
    private readonly chat: OrderChatService,
  ) {}

  async deliver(
    auth: AuthUser,
    publicId: string,
    credentials: AccountCredentials,
    meta: RequestMeta,
    now = new Date(),
  ) {
    const market = auth.market;
    const order = await this.party(auth, publicId, 'seller');
    if (order.status !== 'PAID') throw fail('payment.errors.invalidTransition');
    const accountEnc = this.crypto.encrypt(
      market,
      `account:${order.id}`,
      JSON.stringify(credentials),
    );
    if (order.mediated) return this.submit(auth, order, accountEnc, meta, now);
    const { order: updated } = await this.transitions.apply(market, order.id, 'accountDelivered', {
      actor: 'SELLER',
      actorId: auth.userId,
      meta,
      now,
      data: { accountEnc },
    });
    return orderSummary(market, updated, 'seller', now);
  }

  /**
   * Aracılı devir (Faz 6e, ADR-0041): bilgiler destek görevlisinin doğrulamasına gider, sipariş
   * PAID kalır. Doğrulanana kadar satıcı bilgileri düzeltebilir (sohbette görevlinin isteğiyle).
   */
  private async submit(
    auth: AuthUser,
    order: Order,
    accountEnc: string,
    meta: RequestMeta,
    now: Date,
  ) {
    const market = auth.market;
    if (!order.accountSubmittedAt) {
      const { order: updated } = await this.transitions.apply(
        market,
        order.id,
        'accountSubmitted',
        { actor: 'SELLER', actorId: auth.userId, meta, now, data: { accountEnc } },
      );
      await this.chat.announce(market, updated, 'accountSubmitted');
      return orderSummary(market, updated, 'seller', now);
    }
    const db = this.databases.db(market);
    const { count } = await db.order.updateMany({
      where: { id: order.id, status: 'PAID', mediationVerifiedAt: null },
      data: { accountEnc },
    });
    if (count === 0) throw fail('payment.errors.invalidTransition');
    const updated = await db.order.findUniqueOrThrow({ where: { id: order.id } });
    await this.chat.announce(market, updated, 'accountUpdated');
    return orderSummary(market, updated, 'seller', now);
  }

  /** Aracılı siparişin üçlü sohbeti: alıcı veya satıcı okur. */
  async messages(auth: AuthUser, publicId: string, before?: string) {
    const { order, viewer } = await this.chatParty(auth, publicId);
    return this.chat.list(auth.market, order, viewer, before);
  }

  async send(auth: AuthUser, publicId: string, text: string) {
    const { order, viewer } = await this.chatParty(auth, publicId);
    return this.chat.post(auth.market, order, viewer, text);
  }

  /** Hesap bilgileri alıcıya; her gösterim zaman, IP ve cihazla kaydedilir. */
  async reveal(auth: AuthUser, publicId: string, meta: RequestMeta, now = new Date()) {
    const market = auth.market;
    const order = await this.party(auth, publicId, 'buyer');
    if (!order.deliveredAt || !order.accountEnc) throw fail('digital.errors.notDelivered');
    await this.databases.db(market).$transaction(async (tx) => {
      await tx.digitalCodeView.create({
        data: {
          orderId: order.id,
          userId: auth.userId,
          ip: meta.ip,
          userAgent: meta.userAgent ?? null,
        },
      });
      await tx.order.updateMany({
        where: { id: order.id, codesViewedAt: null },
        data: { codesViewedAt: now },
      });
    });
    const account = JSON.parse(
      this.crypto.decrypt(market, `account:${order.id}`, order.accountEnc),
    ) as AccountCredentials;
    return {
      account,
      mediated: order.mediated,
      checklist: ACCOUNT_CHECKLIST,
      checklistConfirmedAt: order.checklistConfirmedAt?.toISOString() ?? null,
      firstViewedAt: (order.codesViewedAt ?? now).toISOString(),
    };
  }

  /** Alıcı kontrol listesini tamamladı (bilgileri görmeden onaylanamaz). */
  async confirmChecklist(auth: AuthUser, publicId: string, now = new Date()) {
    const order = await this.party(auth, publicId, 'buyer');
    if (order.status !== 'DELIVERED') throw fail('payment.errors.invalidTransition');
    if (!order.codesViewedAt) throw fail('digital.errors.accountNotViewed');
    await this.databases.db(auth.market).order.updateMany({
      where: { id: order.id, checklistConfirmedAt: null },
      data: { checklistConfirmedAt: now },
    });
    return { checklistConfirmedAt: (order.checklistConfirmedAt ?? now).toISOString() };
  }

  /**
   * Bekleme süresinde alıcı hesabın satıcı tarafından geri alındığını bildirir: kazanç bırakılmaz,
   * satıcıya bildirilir; inceleme ve iade Faz 7'nin uyuşmazlık sürecinde.
   */
  async reportRecovery(auth: AuthUser, publicId: string, meta: RequestMeta, now = new Date()) {
    const market = auth.market;
    const order = await this.party(auth, publicId, 'buyer');
    if (
      order.status !== 'COMPLETED' ||
      !order.payoutReleaseAt ||
      order.payoutReleasedAt ||
      order.payoutReleaseAt <= now
    ) {
      throw fail('digital.errors.recoveryWindowClosed');
    }
    const db = this.databases.db(market);
    const held = await db.$transaction(async (tx) => {
      const { count } = await tx.order.updateMany({
        where: { id: order.id, payoutHeldAt: null, payoutReleasedAt: null },
        data: { payoutHeldAt: now },
      });
      if (count === 0) return false;
      // Bildirim hakem kuyruğuna düşer (Faz 7c, ADR-0046): hakem iade veya bekletmeyi kaldırır.
      // Önceki (kapanmış) uyuşmazlık varsa yeniden açılır; geçmişi sipariş olaylarında.
      const arbitration = {
        status: 'IN_ARBITRATION' as const,
        escalation: 'ACCOUNT_RECOVERED' as const,
        escalatedAt: now,
      };
      const reset = {
        outcome: null,
        resolvedAt: null,
        refundMinor: null,
        arbiterId: null,
        arbiterMarket: null,
        arbiterClaimedAt: null,
        decisionOutcome: null,
        decisionRefundMinor: null,
        decisionReason: null,
        decisionSendBack: false,
        decidedAt: null,
        decidedById: null,
        decidedByMarket: null,
        appealDeadline: null,
        appealedAt: null,
        appealedBy: null,
        appealStatement: null,
        firstArbiterId: null,
        firstArbiterMarket: null,
      };
      await tx.dispute.upsert({
        where: { orderId: order.id },
        create: {
          orderId: order.id,
          buyerId: order.buyerId,
          sellerId: order.sellerId,
          reason: 'ACCOUNT_RECOVERED',
          description: '',
          responseDeadline: now,
          ...arbitration,
        },
        update: { ...arbitration, ...reset, version: { increment: 1 } },
      });
      await tx.orderEvent.create({
        data: {
          orderId: order.id,
          event: 'accountRecoveryReported',
          from: order.status,
          to: order.status,
          actor: 'BUYER',
          actorId: auth.userId,
          ip: meta.ip,
          userAgent: meta.userAgent ?? null,
        },
      });
      return true;
    });
    const updated = await db.order.findUniqueOrThrow({ where: { id: order.id } });
    if (held) await this.notifier.recoveryReported(market, updated);
    return { payoutHeldAt: (updated.payoutHeldAt ?? now).toISOString() };
  }

  private async chatParty(auth: AuthUser, publicId: string) {
    const { order, role } = await this.orders.locate(auth, publicId);
    if (order.digitalDelivery !== 'ACCOUNT') throw fail('digital.errors.notAccount');
    const viewer: ChatViewer = {
      side: role === 'buyer' ? 'BUYER' : 'SELLER',
      market: auth.market,
      userId: auth.userId,
    };
    return { order, viewer };
  }

  /** Hesap devri siparişinin tarafı; değilse "bulunamadı" veya hata. */
  private async party(auth: AuthUser, publicId: string, role: 'buyer' | 'seller'): Promise<Order> {
    const located = await this.orders.locate(auth, publicId);
    if (located.role !== role) throw orderNotFound();
    if (located.order.digitalDelivery !== 'ACCOUNT') throw fail('digital.errors.notAccount');
    return located.order;
  }
}
