import { decodeId, encodeId, type Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import type { Order } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { OrderTransitions } from '../orders/order-transitions.service.js';
import { orderAmounts } from '../orders/order-view.js';
import type { AccountCredentials } from './account-transfer.service.js';
import { DigitalCrypto } from './digital-crypto.service.js';
import { CHAT_OPEN_STATUSES, OrderChatService, type ChatViewer } from './order-chat.service.js';

export const MEDIATION_QUEUE_LIMIT = 100;
export type MediationQueueView = 'open' | 'mine';

const iso = (value: Date | null) => value?.toISOString() ?? null;
const notFound = () => new AppException('payment.errors.orderNotFound', HttpStatus.NOT_FOUND);
const notClaimed = () => new AppException('digital.errors.notClaimed', HttpStatus.FORBIDDEN);

const mine = (order: Order, auth: AuthUser) =>
  order.supportId === auth.userId && order.supportMarket === auth.market;

/** Görevlinin siparişte yapabileceği işlemler. */
export function mediationActions(order: Order, auth: AuthUser): string[] {
  const open = CHAT_OPEN_STATUSES.includes(order.status);
  if (!order.supportId) return open ? ['claim'] : [];
  if (!mine(order, auth)) return [];
  const actions: string[] = [];
  if (open) actions.push('release', 'chat');
  if (order.accountEnc && order.accountSubmittedAt) actions.push('account');
  if (order.status === 'PAID') {
    if (order.accountSubmittedAt) actions.push('verify');
    actions.push('reject');
  }
  return actions;
}

/** Personel görünümü: kişisel veri yok (taraflar yalnızca rolleriyle). */
export function mediationOrderView(market: Market, order: Order, auth: AuthUser) {
  return {
    id: encodeId(market, order.id),
    status: order.status,
    listing: { id: encodeId(market, order.listingId), title: order.listingTitle },
    amounts: orderAmounts(order),
    paidAt: iso(order.paidAt),
    accountSubmittedAt: iso(order.accountSubmittedAt),
    mediationVerifiedAt: iso(order.mediationVerifiedAt),
    deliveredAt: iso(order.deliveredAt),
    completedAt: iso(order.completedAt),
    cancelledAt: iso(order.cancelledAt),
    deadlines: {
      ship: iso(order.shipDeadline),
      autoRefund: iso(order.autoRefundAt),
      approve: iso(order.approveDeadline),
    },
    support: {
      claimed: order.supportId !== null,
      mine: mine(order, auth),
      claimedAt: iso(order.supportClaimedAt),
    },
    actions: mediationActions(order, auth),
  };
}

/**
 * Aracılı hesap devri (Faz 6e, ADR-0041). Destek görevlisi (SUPPORT) kuyruktan siparişi üstlenir,
 * alıcı ve satıcıyla üçlü sohbette devri yönetir, satıcının ilettiği bilgileri görüp hesabı
 * doğrular (bilgiler alıcıya açılır) veya reddeder (iade). Her işlem denetim kaydına yazılır;
 * kayıt siparişin marketinde, görevlinin marketi ayrıysa `actorMarket` ile.
 */
@Injectable()
export class MediationService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly transitions: OrderTransitions,
    private readonly crypto: DigitalCrypto,
    private readonly chat: OrderChatService,
    private readonly audit: AuditService,
  ) {}

  /** `open`: sahipsiz ödenmiş siparişler, en eskisi önce; `mine`: görevlinin süren işleri. */
  async queue(market: Market, auth: AuthUser, view: MediationQueueView) {
    const rows = await this.databases.db(market).order.findMany({
      where:
        view === 'open'
          ? { mediated: true, status: 'PAID', supportId: null }
          : {
              mediated: true,
              supportMarket: auth.market,
              supportId: auth.userId,
              status: { in: [...CHAT_OPEN_STATUSES] },
            },
      orderBy: [{ paidAt: 'asc' }, { id: 'asc' }],
      take: MEDIATION_QUEUE_LIMIT,
    });
    return { items: rows.map((order) => mediationOrderView(market, order, auth)) };
  }

  async detail(market: Market, publicId: string, auth: AuthUser) {
    const order = await this.locate(market, publicId);
    const messages = await this.chat.list(market, order, this.viewer(auth));
    return { order: mediationOrderView(market, order, auth), messages };
  }

  messages(market: Market, publicId: string, auth: AuthUser, before?: string) {
    return this.locate(market, publicId).then((order) =>
      this.chat.list(market, order, this.viewer(auth), before),
    );
  }

  async send(market: Market, publicId: string, auth: AuthUser, text: string) {
    const order = this.claimedBy(await this.locate(market, publicId), auth);
    return this.chat.post(market, order, this.viewer(auth), text);
  }

  /** Siparişi üstlenir (aynı anda tek görevli: koşullu güncelleme). */
  async claim(
    market: Market,
    publicId: string,
    auth: AuthUser,
    meta: RequestMeta,
    now = new Date(),
  ) {
    const order = await this.locate(market, publicId);
    const db = this.databases.db(market);
    const claimed = await db.$transaction(async (tx) => {
      const { count } = await tx.order.updateMany({
        where: { id: order.id, supportId: null, status: { in: [...CHAT_OPEN_STATUSES] } },
        data: { supportId: auth.userId, supportMarket: auth.market, supportClaimedAt: now },
      });
      if (count === 0) return null;
      await this.record(tx, market, auth, order, AUDIT_ACTIONS.supportOrderClaimed, meta);
      return this.chat.system(market, order.id, 'supportJoined', tx);
    });
    if (!claimed) throw new AppException('digital.errors.alreadyClaimed', HttpStatus.CONFLICT);
    const updated = await db.order.findUniqueOrThrow({ where: { id: order.id } });
    this.chat.publish(market, updated, claimed);
    return mediationOrderView(market, updated, auth);
  }

  /** Siparişi bırakır: üstlenen görevli veya yönetici (ADMIN). */
  async release(market: Market, publicId: string, auth: AuthUser, meta: RequestMeta) {
    const order = await this.locate(market, publicId);
    if (!order.supportId) throw notClaimed();
    if (!mine(order, auth) && !(await this.isAdmin(auth))) throw notClaimed();
    const db = this.databases.db(market);
    const row = await db.$transaction(async (tx) => {
      const { count } = await tx.order.updateMany({
        where: { id: order.id, supportId: order.supportId, supportMarket: order.supportMarket },
        data: { supportId: null, supportMarket: null, supportClaimedAt: null },
      });
      if (count === 0) return null;
      await this.record(tx, market, auth, order, AUDIT_ACTIONS.supportOrderReleased, meta);
      return this.chat.system(market, order.id, 'supportLeft', tx);
    });
    if (!row) throw new AppException('payment.errors.conflict', HttpStatus.CONFLICT);
    // Bırakan görevli de son iletiyi görsün: yayın bırakılmadan önceki taraflara.
    this.chat.publish(market, order, row);
    const updated = await db.order.findUniqueOrThrow({ where: { id: order.id } });
    return mediationOrderView(market, updated, auth);
  }

  /** Satıcının ilettiği hesap bilgileri; her gösterim erişim kaydına ve denetim kaydına yazılır. */
  async account(market: Market, publicId: string, auth: AuthUser, meta: RequestMeta) {
    const order = this.claimedBy(await this.locate(market, publicId), auth);
    if (!order.accountEnc || !order.accountSubmittedAt) {
      throw new AppException('digital.errors.accountNotSubmitted', HttpStatus.CONFLICT);
    }
    await this.databases.db(market).$transaction(async (tx) => {
      await tx.digitalCodeView.create({
        data: {
          orderId: order.id,
          userId: auth.userId,
          ip: meta.ip,
          userAgent: meta.userAgent ?? null,
        },
      });
      await this.record(tx, market, auth, order, AUDIT_ACTIONS.supportAccountViewed, meta);
    });
    const account = JSON.parse(
      this.crypto.decrypt(market, `account:${order.id}`, order.accountEnc),
    ) as AccountCredentials;
    return { account, submittedAt: order.accountSubmittedAt.toISOString() };
  }

  /** Hesap doğrulandı: sipariş teslim edildi, bilgiler alıcıya açılır, onay süresi başlar. */
  async verify(
    market: Market,
    publicId: string,
    auth: AuthUser,
    meta: RequestMeta,
    now = new Date(),
  ) {
    const order = this.claimedBy(await this.locate(market, publicId), auth);
    const { order: updated } = await this.transitions.apply(market, order.id, 'mediationVerified', {
      actor: 'STAFF',
      actorId: auth.userId,
      meta,
      now,
      metadata: { actorMarket: auth.market },
    });
    await this.record(
      this.databases.db(market),
      market,
      auth,
      order,
      AUDIT_ACTIONS.mediationVerified,
      meta,
    );
    await this.chat.announce(market, updated, 'mediationVerified');
    return mediationOrderView(market, updated, auth);
  }

  /** Hesap doğrulanamadı: gerekçe sohbete yazılır, sipariş iade edilir. */
  async reject(
    market: Market,
    publicId: string,
    auth: AuthUser,
    reason: string,
    meta: RequestMeta,
    now = new Date(),
  ) {
    const order = this.claimedBy(await this.locate(market, publicId), auth);
    if (order.status !== 'PAID') {
      throw new AppException('payment.errors.invalidTransition', HttpStatus.CONFLICT);
    }
    // Gerekçe iade öncesi yazılır: sohbet kapanınca yazılamaz.
    await this.chat.post(market, order, this.viewer(auth), reason);
    const { order: updated } = await this.transitions.apply(market, order.id, 'mediationRejected', {
      actor: 'STAFF',
      actorId: auth.userId,
      meta,
      now,
      metadata: { actorMarket: auth.market },
    });
    await this.record(
      this.databases.db(market),
      market,
      auth,
      order,
      AUDIT_ACTIONS.mediationRejected,
      meta,
    );
    await this.chat.announce(market, updated, 'mediationRejected');
    return mediationOrderView(market, updated, auth);
  }

  /** Aracılı sipariş; başka marketin kimliği veya aracısız sipariş personel için yoktur. */
  private async locate(market: Market, publicId: string): Promise<Order> {
    const decoded = decodeId(publicId);
    if (decoded?.market !== market) throw notFound();
    const order = await this.databases.db(market).order.findUnique({ where: { id: decoded.uuid } });
    if (!order?.mediated) throw notFound();
    return order;
  }

  private claimedBy(order: Order, auth: AuthUser): Order {
    if (!mine(order, auth)) throw notClaimed();
    return order;
  }

  private viewer(auth: AuthUser): ChatViewer {
    return { side: 'SUPPORT', market: auth.market, userId: auth.userId };
  }

  private async isAdmin(auth: AuthUser): Promise<boolean> {
    const user = await this.databases.db(auth.market).user.findUnique({
      where: { id: auth.userId },
      select: { staffRoles: true },
    });
    return user?.staffRoles.includes('ADMIN') ?? false;
  }

  private record(
    db: Parameters<AuditService['record']>[0],
    market: Market,
    auth: AuthUser,
    order: Order,
    action: (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS],
    meta: RequestMeta,
  ) {
    return this.audit.record(db, market, {
      action,
      actorId: auth.userId,
      targetId: order.id,
      meta,
      ...(auth.market !== market ? { metadata: { actorMarket: auth.market } } : {}),
    });
  }
}
