import { getMarketConfig, RISK_SIGNALS, type RiskSignal } from '@argus/config';
import { decodeId, encodeId, type Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import type { Order, OrderStatus, Prisma } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { ORDER_RULES, riskPending } from '../orders/order-machine.js';
import { OrderNotifier } from '../orders/order-notifier.service.js';
import { OrderTransitions } from '../orders/order-transitions.service.js';
import { orderAmounts } from '../orders/order-view.js';
import type { SignalHit } from './risk-signals.js';

export const RISK_QUEUE_LIMIT = 100;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

export type RiskQueueView = 'open' | 'reviewed';

/** Kuyrukta görünen bekleyen siparişler: ödenmiş, iadeyle veya iptalle kapanmamış. */
export const HELD_STATUSES: readonly OrderStatus[] = [
  'PAID',
  'SHIPPED',
  'DELIVERED',
  'COMPLETED',
  'REFUND_REQUESTED',
  'DISPUTED',
];
const DISPUTE_STATUSES: readonly OrderStatus[] = ['REFUND_REQUESTED', 'DISPUTED'];

const iso = (value: Date | null) => value?.toISOString() ?? null;
const notFound = () => new AppException('risk.errors.notFound', HttpStatus.NOT_FOUND);
const reviewed = () => new AppException('risk.errors.alreadyReviewed', HttpStatus.CONFLICT);

/** Kayıttaki sinyaller; bilinmeyen kod (ayar değişti) gösterilmez. */
function signalsOf(value: unknown): SignalHit[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (s): s is SignalHit =>
      typeof s === 'object' &&
      s !== null &&
      RISK_SIGNALS.includes((s as { code: RiskSignal }).code) &&
      typeof (s as { weight: unknown }).weight === 'number',
  );
}

/** Ret (alıcıya iade) uygulanabilir mi: durum makinesinin koşulu. */
function rejectable(order: Order): boolean {
  const rule = ORDER_RULES.riskRejected;
  return rule.from.includes(order.status) && !rule.guard?.(order, new Date());
}

/** RISK görevlisinin siparişte yapabileceği işlemler. */
export function riskActions(order: Order): string[] {
  if (!riskPending(order)) return [];
  return rejectable(order) ? ['approve', 'reject'] : ['approve'];
}

/**
 * Dolandırıcılık incelemesi (Faz 7d, ADR-0047). Skoru eşiği aşan siparişte ödeme alınır,
 * kazanç RISK görevlisinin kararına kadar bırakılmaz (otomatik bırakma yok; süre aşımı yalnızca
 * kuyrukta işaretlenir). Onay kazancı normal akışa bırakır; ret alıcıya tam iade yapar ve ilanı
 * kaldırır. Uyuşmazlık açıkken ret yok: karar hakemde, onayla kazanç yine bekler.
 */
@Injectable()
export class RiskReviewService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly transitions: OrderTransitions,
    private readonly notifier: OrderNotifier,
    private readonly audit: AuditService,
  ) {}

  /** `open`: incelenmemiş bekletmeler (en eski önce); `reviewed`: son kararlar. */
  async queue(market: Market, view: RiskQueueView, now = new Date()) {
    const rows = await this.databases.db(market).order.findMany({
      where:
        view === 'open'
          ? {
              riskHoldAt: { not: null },
              riskReviewedAt: null,
              status: { in: [...HELD_STATUSES] },
              payoutReleasedAt: null,
            }
          : { riskReviewedAt: { not: null } },
      orderBy:
        view === 'open' ? [{ riskHoldAt: 'asc' }, { id: 'asc' }] : [{ riskReviewedAt: 'desc' }],
      take: RISK_QUEUE_LIMIT,
    });
    return { items: rows.map((order) => this.summary(market, order, now)) };
  }

  /**
   * Ayrıntı: sinyaller, taraf bilgileri (yalnızca rol, hesap yaşı, doğrulama seviyesi ve geçmiş
   * sayıları; kişisel veri yok), tutarlar ve kazanç durumu. İnceleme denetim kaydına yazılır.
   */
  async detail(
    market: Market,
    publicId: string,
    auth: AuthUser,
    meta: RequestMeta,
    now = new Date(),
  ) {
    const db = this.databases.db(market);
    const order = await this.locate(market, publicId);
    const assessment = await db.riskAssessment.findUnique({ where: { orderId: order.id } });
    const party = async (userId: string, role: 'buyer' | 'seller') => {
      const user = await db.user.findUnique({
        where: { id: userId },
        select: { createdAt: true, kycLevel: true, status: true, type: true },
      });
      const where: Prisma.OrderWhereInput =
        role === 'buyer' ? { buyerId: userId } : { sellerId: userId };
      const [completed, refunded] = await Promise.all([
        db.order.count({ where: { ...where, status: 'COMPLETED' } }),
        db.order.count({ where: { ...where, status: 'REFUNDED' } }),
      ]);
      return {
        accountAgeDays: user
          ? Math.max(0, Math.floor((now.getTime() - user.createdAt.getTime()) / DAY_MS))
          : null,
        kycLevel: user?.kycLevel ?? null,
        status: user?.status ?? null,
        type: user?.type ?? null,
        completedOrders: completed,
        refundedOrders: refunded,
      };
    };
    const [buyer, seller] = await Promise.all([
      party(order.buyerId, 'buyer'),
      party(order.sellerId, 'seller'),
    ]);
    await this.record(market, auth, order, AUDIT_ACTIONS.riskViewed, meta);
    return {
      ...this.summary(market, order, now),
      signals: signalsOf(assessment?.signals),
      reviewScore: getMarketConfig(market).fraud.reviewScore,
      order: {
        digitalDelivery: order.digitalDelivery,
        mediated: order.mediated,
        listing: { id: encodeId(market, order.listingId), title: order.listingTitle },
        amounts: orderAmounts(order),
        paidAt: iso(order.paidAt),
        deliveredAt: iso(order.deliveredAt),
        completedAt: iso(order.completedAt),
        payout: {
          releaseAt: iso(order.payoutReleaseAt),
          releasedAt: iso(order.payoutReleasedAt),
          heldAt: iso(order.payoutHeldAt),
        },
      },
      buyer,
      seller,
    };
  }

  /**
   * Onay: kazanç normal akışa döner. Sipariş tamamlanmışsa bekletilen kazanç hemen bırakılır
   * (hesap satışında geri alma süresi sürüyorsa süre sonunda) ve satıcıya bildirilir.
   */
  async approve(
    market: Market,
    publicId: string,
    auth: AuthUser,
    input: { readonly note?: string | undefined },
    meta: RequestMeta,
    now = new Date(),
  ) {
    const db = this.databases.db(market);
    const order = await this.locate(market, publicId);
    await db.$transaction(async (tx) => {
      // Sürüm artar: aynı anda gelen ret eski sürümle geçemez.
      const { count } = await tx.order.updateMany({
        where: { id: order.id, riskHoldAt: { not: null }, riskReviewedAt: null },
        data: {
          ...this.review(auth, 'APPROVED', input.note, now),
          version: { increment: 1 },
        },
      });
      if (count === 0) throw reviewed();
      await tx.orderEvent.create({
        data: {
          orderId: order.id,
          event: 'riskApproved',
          from: order.status,
          to: order.status,
          actor: 'STAFF',
          actorId: auth.userId,
          ip: meta.ip,
          userAgent: meta.userAgent ?? null,
        },
      });
      await this.record(market, auth, order, AUDIT_ACTIONS.riskApproved, meta, tx);
    });
    const updated = await db.order.findUniqueOrThrow({ where: { id: order.id } });
    if (updated.status === 'COMPLETED') {
      await this.transitions.releasePayout(market, order.id, now);
      await this.notifier.riskCleared(market, updated);
    }
    return this.summary(market, await db.order.findUniqueOrThrow({ where: { id: order.id } }), now);
  }

  /**
   * Ret: alıcıya tam iade (durum makinesi `riskRejected`; satıcı kaynaklı başarısızlık), ilan
   * `FRAUD` koduyla kaldırılır. Gerekçe iç kayıttır; taraflara bildirim sinyal içermez.
   */
  async reject(
    market: Market,
    publicId: string,
    auth: AuthUser,
    input: { readonly note: string },
    meta: RequestMeta,
    now = new Date(),
  ) {
    const order = await this.locate(market, publicId);
    if (!riskPending(order)) throw reviewed();
    if (DISPUTE_STATUSES.includes(order.status)) {
      throw new AppException('risk.errors.disputeOpen', HttpStatus.CONFLICT);
    }
    const { order: updated } = await this.transitions.apply(market, order.id, 'riskRejected', {
      actor: 'STAFF',
      actorId: auth.userId,
      meta,
      now,
      data: this.review(auth, 'REJECTED', input.note, now),
      within: async (tx, current) => {
        if (!riskPending(current)) throw reviewed();
        await this.removeListing(tx, current, auth, now);
        await this.record(market, auth, current, AUDIT_ACTIONS.riskRejected, meta, tx);
      },
    });
    return this.summary(market, updated, now);
  }

  /** Siparişin ilanı yayından kalkar (satılmış veya süresi geçmiş olsa da tekrar açılamasın). */
  private async removeListing(
    tx: Prisma.TransactionClient,
    order: Order,
    auth: AuthUser,
    now: Date,
  ): Promise<void> {
    const listing = await tx.listing.findUnique({
      where: { id: order.listingId },
      select: { status: true },
    });
    if (!listing || listing.status === 'REJECTED' || listing.status === 'DRAFT') return;
    const { count } = await tx.listing.updateMany({
      where: { id: order.listingId, status: listing.status },
      data: { status: 'REJECTED', rejectCode: 'FRAUD', rejectReason: null, updatedAt: now },
    });
    if (count === 0) return;
    await tx.listingEvent.create({
      data: {
        listingId: order.listingId,
        fromStatus: listing.status,
        toStatus: 'REJECTED',
        actorId: auth.userId,
        reason: `FRAUD: order:${order.id}`,
      },
    });
  }

  private review(
    auth: AuthUser,
    outcome: 'APPROVED' | 'REJECTED',
    note: string | undefined,
    now: Date,
  ) {
    return {
      riskReviewedAt: now,
      riskReviewedById: auth.userId,
      riskReviewedByMarket: auth.market,
      riskOutcome: outcome,
      riskNote: note?.trim() || null,
    } as const;
  }

  private summary(market: Market, order: Order, now: Date) {
    const sla = getMarketConfig(market).fraud.reviewSlaHours * HOUR_MS;
    const pending = riskPending(order);
    return {
      id: encodeId(market, order.id),
      status: order.status,
      fulfillment: order.fulfillment,
      listingTitle: order.listingTitle,
      total: { amountMinor: Number(order.buyerTotalMinor), currency: order.currency },
      score: order.riskScore,
      heldAt: iso(order.riskHoldAt),
      overdue:
        pending && order.riskHoldAt !== null && now.getTime() - order.riskHoldAt.getTime() > sla,
      // Sipariş tamamlandı, kazanç yalnızca bu inceleme yüzünden bekliyor.
      payoutWaiting: pending && order.status === 'COMPLETED',
      disputeOpen: DISPUTE_STATUSES.includes(order.status),
      review: order.riskReviewedAt
        ? {
            outcome: order.riskOutcome,
            note: order.riskNote,
            at: order.riskReviewedAt.toISOString(),
          }
        : null,
      actions: riskActions(order),
    };
  }

  /** Başka marketin kimliği veya incelemeye düşmemiş sipariş görevli için yoktur. */
  private async locate(market: Market, publicId: string): Promise<Order> {
    const decoded = decodeId(publicId);
    if (decoded?.market !== market) throw notFound();
    const order = await this.databases.db(market).order.findUnique({
      where: { id: decoded.uuid },
    });
    if (!order?.riskHoldAt) throw notFound();
    return order;
  }

  private record(
    market: Market,
    auth: AuthUser,
    order: Order,
    action: (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS],
    meta: RequestMeta,
    tx?: Prisma.TransactionClient,
  ) {
    return this.audit.record(tx ?? this.databases.db(market), market, {
      action,
      actorId: auth.userId,
      targetId: order.id,
      meta,
      metadata: auth.market !== market ? { actorMarket: auth.market } : {},
    });
  }
}
