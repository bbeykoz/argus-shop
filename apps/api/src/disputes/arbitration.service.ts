import { getMarketConfig } from '@argus/config';
import { decodeId, encodeId, type Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import { OrderChatService } from '../digital/order-chat.service.js';
import type { Dispute, DisputeEvidence, Order } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { ConversationsService } from '../messaging/conversations.service.js';
import { OrderNotifier } from '../orders/order-notifier.service.js';
import { orderAmounts } from '../orders/order-view.js';
import { StorageService } from '../storage/storage.service.js';
import { DisputeDecisionsService, type DecisionInput } from './dispute-decisions.service.js';
import { moveDispute } from './dispute-money.js';

export const ARBITRATION_QUEUE_LIMIT = 100;
/** Sohbetten hakeme gösterilen son ileti sayısı. */
const MESSAGE_CONTEXT = 100;
const EVIDENCE_URL_TTL = 600;
const HOUR = 3_600_000;

export type ArbitrationQueueView = 'open' | 'mine' | 'decided';

type DisputeRow = Dispute & { order: Order };
type DisputeDetail = DisputeRow & { evidence: DisputeEvidence[] };

const iso = (value: Date | null) => value?.toISOString() ?? null;
const notFound = () => new AppException('dispute.errors.notFound', HttpStatus.NOT_FOUND);
const notClaimed = () => new AppException('dispute.errors.notClaimed', HttpStatus.FORBIDDEN);
const notAllowed = () => new AppException('payment.errors.invalidTransition', HttpStatus.CONFLICT);

const mine = (d: Dispute, auth: AuthUser) =>
  d.arbiterId === auth.userId && d.arbiterMarket === auth.market;
/** İtirazı ilk kararı veren hakem inceleyemez. */
const firstArbiter = (d: Dispute, auth: AuthUser) =>
  d.appealedAt !== null && d.firstArbiterId === auth.userId && d.firstArbiterMarket === auth.market;

/** Hakemin uyuşmazlıkta yapabileceği işlemler. */
export function arbitrationActions(d: Dispute, auth: AuthUser): string[] {
  if (d.status !== 'IN_ARBITRATION') return [];
  if (!d.arbiterId) return firstArbiter(d, auth) ? [] : ['claim'];
  return mine(d, auth) ? ['release', 'decide'] : [];
}

/**
 * Hakem paneli (Faz 7c, ADR-0046). Hakem (ARBITER) yalnızca yetkili olduğu marketin
 * uyuşmazlıklarını görür: kuyruktan üstlenir, iki tarafın kanıtını, açıklamalarını, sohbeti ve
 * kargo kayıtlarını yan yana inceler, gerekçeli karar verir. İlk karar itiraz süresi bitince,
 * itirazdaki karar hemen uygulanır. Görünümde taraflar yalnızca rolleriyle (kişisel veri yok);
 * her inceleme ve karar denetim kaydında.
 */
@Injectable()
export class ArbitrationService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly decisions: DisputeDecisionsService,
    private readonly conversations: ConversationsService,
    private readonly chat: OrderChatService,
    private readonly storage: StorageService,
    private readonly notifier: OrderNotifier,
    private readonly audit: AuditService,
  ) {}

  /**
   * `open`: sahipsiz, hakeme düşmüş uyuşmazlıklar (en eski önce); `mine`: hakemin üstlendikleri;
   * `decided`: itiraz süresi bekleyen kararlar.
   */
  async queue(market: Market, auth: AuthUser, view: ArbitrationQueueView) {
    const where =
      view === 'open'
        ? { status: 'IN_ARBITRATION' as const, arbiterId: null }
        : view === 'mine'
          ? {
              status: 'IN_ARBITRATION' as const,
              arbiterId: auth.userId,
              arbiterMarket: auth.market,
            }
          : { status: 'DECIDED' as const };
    const rows = await this.databases.db(market).dispute.findMany({
      where,
      orderBy: [{ escalatedAt: 'asc' }, { id: 'asc' }],
      take: ARBITRATION_QUEUE_LIMIT,
      include: { order: true },
    });
    return { items: rows.map((row) => this.summary(market, row, auth)) };
  }

  /**
   * Ayrıntı: sipariş tutarları, iki tarafın açıklaması ve kanıtı, ilan sohbeti (aracılı
   * siparişte sipariş sohbeti), kargo hareketleri ve karar formunun sınırları. İnceleme denetim
   * kaydına yazılır: özel yazışmayı kim, ne zaman okudu.
   */
  async detail(market: Market, publicId: string, auth: AuthUser, meta: RequestMeta) {
    const db = this.databases.db(market);
    const row = await this.locate(market, publicId);
    const { order } = row;
    const [shipments, conversation, costs] = await Promise.all([
      db.shipment.findMany({
        where: { orderId: order.id },
        orderBy: { createdAt: 'asc' },
      }),
      db.conversation.findUnique({
        where: {
          listingId_buyerMarket_buyerId: {
            listingId: order.listingId,
            buyerMarket: market,
            buyerId: order.buyerId,
          },
        },
      }),
      this.decisions.costs(market, order),
    ]);
    const [events, messages] = await Promise.all([
      db.shipmentEvent.findMany({
        where: { shipmentId: { in: shipments.map((s) => s.id) } },
        orderBy: { occurredAt: 'asc' },
      }),
      conversation
        ? db.message.findMany({
            where: { conversationId: conversation.id },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            take: MESSAGE_CONTEXT,
            include: { offer: true },
          })
        : Promise.resolve([]),
    ]);
    const photos = await this.conversations.photoUrls(messages);
    const orderChat = order.mediated
      ? await this.chat.list(market, order, {
          side: 'SUPPORT',
          market: auth.market,
          userId: auth.userId,
        })
      : null;
    await this.record(market, auth, row, AUDIT_ACTIONS.disputeViewed, meta);
    const money = (amount: bigint) => ({ amountMinor: Number(amount), currency: order.currency });
    return {
      ...this.summary(market, row, auth),
      order: {
        id: encodeId(market, order.id),
        status: order.status,
        fulfillment: order.fulfillment,
        digitalDelivery: order.digitalDelivery,
        mediated: order.mediated,
        listing: { id: encodeId(market, order.listingId), title: order.listingTitle },
        amounts: orderAmounts(order),
        paidAt: iso(order.paidAt),
        deliveredAt: iso(order.deliveredAt),
        completedAt: iso(order.completedAt),
        payoutHeldAt: iso(order.payoutHeldAt),
      },
      description: row.description,
      sellerStatement: row.sellerStatement,
      responseDeadline: row.responseDeadline.toISOString(),
      respondedAt: iso(row.respondedAt),
      returnDeliveredAt: iso(row.returnDeliveredAt),
      appeal: row.appealedAt
        ? { by: row.appealedBy, statement: row.appealStatement, at: row.appealedAt.toISOString() }
        : null,
      decision: row.decidedAt
        ? {
            outcome: row.decisionOutcome,
            refund: row.decisionRefundMinor === null ? null : money(row.decisionRefundMinor),
            reason: row.decisionReason,
            sendBack: row.decisionSendBack,
            decidedAt: row.decidedAt.toISOString(),
            appealDeadline: iso(row.appealDeadline),
          }
        : null,
      evidence: await Promise.all(
        row.evidence.map(async (e) => ({
          party: e.party,
          kind: e.kind,
          contentType: e.contentType,
          url: await this.storage.createDownload(e.key, EVIDENCE_URL_TTL),
          createdAt: e.createdAt.toISOString(),
        })),
      ),
      shipments: shipments.map((s) => ({
        kind: s.kind,
        carrier: s.carrier,
        mode: s.mode,
        status: s.status,
        trackingNumber: s.trackingNumber,
        createdAt: s.createdAt.toISOString(),
        events: events
          .filter((e) => e.shipmentId === s.id)
          .map((e) => ({
            status: e.status,
            location: e.location,
            occurredAt: e.occurredAt.toISOString(),
          })),
      })),
      // `fromMe` alıcının iletisidir.
      messages: messages
        .reverse()
        .map((m) => this.conversations.messageView({ market, side: 'BUYER' }, m, photos)),
      orderChat,
      limits: {
        total: money(costs.totalMinor),
        maxRefund: money(costs.maxRefundMinor),
        returnShipping: money(costs.returnMinor),
        sendBackShipping: money(costs.sendBackMinor),
        canSendBack: costs.canSendBack,
      },
    };
  }

  /** Uyuşmazlığı üstlenir (aynı anda tek hakem: koşullu güncelleme). */
  async claim(
    market: Market,
    publicId: string,
    auth: AuthUser,
    meta: RequestMeta,
    now = new Date(),
  ) {
    const row = await this.locate(market, publicId);
    if (firstArbiter(row, auth)) {
      throw new AppException('dispute.errors.sameArbiter', HttpStatus.FORBIDDEN);
    }
    const db = this.databases.db(market);
    const { count } = await db.dispute.updateMany({
      where: { id: row.id, status: 'IN_ARBITRATION', arbiterId: null },
      data: { arbiterId: auth.userId, arbiterMarket: auth.market, arbiterClaimedAt: now },
    });
    if (count === 0) {
      throw new AppException('dispute.errors.alreadyClaimed', HttpStatus.CONFLICT);
    }
    await this.record(market, auth, row, AUDIT_ACTIONS.disputeClaimed, meta);
    return this.summary(market, await this.locate(market, publicId), auth);
  }

  /** Uyuşmazlığı bırakır: üstlenen hakem veya yönetici (ADMIN). */
  async release(market: Market, publicId: string, auth: AuthUser, meta: RequestMeta) {
    const row = await this.locate(market, publicId);
    if (!row.arbiterId) throw notClaimed();
    if (!mine(row, auth) && !(await this.isAdmin(auth))) throw notClaimed();
    const { count } = await this.databases.db(market).dispute.updateMany({
      where: {
        id: row.id,
        status: 'IN_ARBITRATION',
        arbiterId: row.arbiterId,
        arbiterMarket: row.arbiterMarket,
      },
      data: { arbiterId: null, arbiterMarket: null, arbiterClaimedAt: null },
    });
    if (count === 0) throw new AppException('payment.errors.conflict', HttpStatus.CONFLICT);
    await this.record(market, auth, row, AUDIT_ACTIONS.disputeReleased, meta);
    return this.summary(market, await this.locate(market, publicId), auth);
  }

  /**
   * Gerekçeli karar. İlk karar `DECIDED` olur; taraflar itiraz süresinde bir kez itiraz edebilir,
   * süre bitince zamanlayıcı uygular. İtirazdaki karar kesindir ve hemen uygulanır.
   */
  async decide(
    market: Market,
    publicId: string,
    input: DecisionInput & { readonly reason: string },
    auth: AuthUser,
    meta: RequestMeta,
    now = new Date(),
  ) {
    const row = await this.locate(market, publicId);
    if (row.status !== 'IN_ARBITRATION') throw notAllowed();
    if (!mine(row, auth)) throw notClaimed();
    await this.decisions.validate(market, row.order, input);
    const final = row.appealedAt !== null;
    const hours = getMarketConfig(market).disputes.appealHours;
    const db = this.databases.db(market);
    await db.$transaction(async (tx) => {
      await moveDispute(tx, row, 'IN_ARBITRATION', {
        status: 'DECIDED',
        decisionOutcome: input.outcome,
        decisionRefundMinor:
          input.outcome === 'PARTIAL_REFUND' ? (input.refundMinor ?? null) : null,
        decisionReason: input.reason,
        decisionSendBack: input.sendBack,
        decidedAt: now,
        decidedById: auth.userId,
        decidedByMarket: auth.market,
        // İtirazdaki karar kesin: süre hemen dolar (uygulama başarısız olursa tarama yeniden dener).
        appealDeadline: final ? now : new Date(now.getTime() + hours * HOUR),
      });
      await tx.orderEvent.create({
        data: {
          orderId: row.orderId,
          event: 'disputeDecided',
          from: row.order.status,
          to: row.order.status,
          actor: 'STAFF',
          actorId: auth.userId,
          ip: meta.ip ?? null,
          userAgent: meta.userAgent ?? null,
          metadata: {
            outcome: input.outcome,
            final,
            ...(auth.market !== market ? { actorMarket: auth.market } : {}),
          },
        },
      });
    });
    await this.record(market, auth, row, AUDIT_ACTIONS.disputeDecided, meta, {
      outcome: input.outcome,
      final,
    });
    const decided = await this.locate(market, publicId);
    if (final) {
      await this.decisions.apply(
        market,
        decided,
        { actor: 'STAFF', actorId: auth.userId, actorMarket: auth.market, meta },
        now,
      );
    } else {
      await this.notifier.disputeDecided(market, row.order, hours);
    }
    return this.summary(market, await this.locate(market, publicId), auth);
  }

  private summary(market: Market, row: DisputeRow, auth: AuthUser) {
    const { order } = row;
    return {
      id: encodeId(market, order.id),
      listingTitle: order.listingTitle,
      fulfillment: order.fulfillment,
      reason: row.reason,
      escalation: row.escalation,
      status: row.status,
      outcome: row.outcome,
      total: { amountMinor: Number(order.buyerTotalMinor), currency: order.currency },
      escalatedAt: iso(row.escalatedAt),
      appealed: row.appealedAt !== null,
      appealDeadline: iso(row.appealDeadline),
      arbiter: {
        claimed: row.arbiterId !== null,
        mine: mine(row, auth),
        claimedAt: iso(row.arbiterClaimedAt),
      },
      actions: arbitrationActions(row, auth),
    };
  }

  /** Başka marketin kimliği veya uyuşmazlığı olmayan sipariş hakem için yoktur. */
  private async locate(market: Market, publicId: string): Promise<DisputeDetail> {
    const decoded = decodeId(publicId);
    if (decoded?.market !== market) throw notFound();
    const row = await this.databases.db(market).dispute.findUnique({
      where: { orderId: decoded.uuid },
      include: { order: true, evidence: { orderBy: { createdAt: 'asc' } } },
    });
    if (!row) throw notFound();
    return row;
  }

  private async isAdmin(auth: AuthUser): Promise<boolean> {
    const user = await this.databases.db(auth.market).user.findUnique({
      where: { id: auth.userId },
      select: { staffRoles: true },
    });
    return user?.staffRoles.includes('ADMIN') ?? false;
  }

  private record(
    market: Market,
    auth: AuthUser,
    row: Dispute,
    action: (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS],
    meta: RequestMeta,
    extra: Record<string, unknown> = {},
  ) {
    return this.audit.record(this.databases.db(market), market, {
      action,
      actorId: auth.userId,
      targetId: row.orderId,
      meta,
      metadata: { ...extra, ...(auth.market !== market ? { actorMarket: auth.market } : {}) },
    });
  }
}
