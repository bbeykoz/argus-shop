import { getMarketConfig, type PenaltyLevel, type PenaltyReason } from '@argus/config';
import { decodeId, encodeId, type Market } from '@argus/types';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import type { Penalty, PenaltyAppeal, Prisma } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { OrderTransitions } from '../orders/order-transitions.service.js';
import {
  appealDeadline,
  endsAtFor,
  isActive,
  STANDING_STATUSES,
  suggestLevel,
} from './penalty-rules.js';
import { StandingService } from './standing.service.js';

export const APPEAL_QUEUE_PAGE = 50;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Askıya alma ve kapatmada iptal edilen, parası emanete girmemiş siparişler. */
const UNPAID_STATUSES = ['PENDING_PAYMENT', 'AWAITING_SHIPMENT'] as const;

type PenaltyError =
  | 'notFound'
  | 'alreadyAppealed'
  | 'revoked'
  | 'appealExpired'
  | 'self'
  | 'userUnavailable'
  | 'listingMismatch'
  | 'sameReviewer'
  | 'appealClosed';
const error = (key: PenaltyError, status: HttpStatus) =>
  new AppException(`penalties.errors.${key}`, status);
const notFound = () => error('notFound', HttpStatus.NOT_FOUND);

type PenaltyWithAppeal = Penalty & { appeal: PenaltyAppeal | null };

export interface ApplyInput {
  readonly level: PenaltyLevel;
  readonly reason: PenaltyReason;
  readonly statement: string;
  readonly days?: number | undefined;
  readonly listingId?: string | undefined;
  /** Yaptırımın dayandığı DSA bildirimi (ADR-0065). */
  readonly dsaNoticeId?: string | undefined;
}

function appealView(appeal: PenaltyAppeal | null) {
  if (!appeal) return null;
  return {
    status: appeal.status,
    statement: appeal.statement,
    decisionNote: appeal.decisionNote,
    createdAt: appeal.createdAt.toISOString(),
    decidedAt: appeal.decidedAt?.toISOString() ?? null,
  };
}

/**
 * Yaptırım kararları ve itirazlar (Faz 7e, ADR-0048). Görevli seviyeyi ve gerekçeyi seçer; sistem
 * geçmişe göre önerir. Askıya alma ve kapatmada ödenmemiş siparişler iptal olur, ödenmişler
 * emanette tamamlanır. İtirazı yaptırımı veren görevli karara bağlayamaz.
 */
@Injectable()
export class PenaltiesService {
  private readonly logger = new Logger(PenaltiesService.name);

  constructor(
    private readonly databases: DatabaseRouter,
    private readonly standing: StandingService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly transitions: OrderTransitions,
  ) {}

  // --- Kullanıcı ----------------------------------------------------------------------------

  /** Kullanıcının yaptırımları, gerekçeleri ve itiraz durumu. */
  async mine(auth: AuthUser, now = new Date()) {
    const db = this.databases.db(auth.market);
    const config = getMarketConfig(auth.market).penalties;
    const [user, rows] = await Promise.all([
      db.user.findUnique({
        where: { id: auth.userId },
        select: { status: true, restrictedUntil: true },
      }),
      db.penalty.findMany({
        where: { userId: auth.userId },
        include: { appeal: true },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
    ]);
    return {
      status: user?.status ?? 'ACTIVE',
      until: user?.restrictedUntil?.toISOString() ?? null,
      items: rows.map((p) => {
        const until = appealDeadline(p.createdAt, config);
        return {
          id: encodeId(auth.market, p.id),
          level: p.level,
          reason: p.reason,
          statement: p.statement,
          automated: p.source === 'AUTOMATED',
          startsAt: p.startsAt.toISOString(),
          endsAt: p.endsAt?.toISOString() ?? null,
          active: isActive(p, now),
          revokedAt: p.revokedAt?.toISOString() ?? null,
          createdAt: p.createdAt.toISOString(),
          appealUntil: until.toISOString(),
          canAppeal: !p.appeal && !p.revokedAt && until > now,
          appeal: appealView(p.appeal),
        };
      }),
    };
  }

  /** İtiraz (DSA md. 20): yaptırım başına bir kez, verildiği andan market süresi içinde. */
  async appeal(auth: AuthUser, publicId: string, statement: string, meta: RequestMeta) {
    const decoded = decodeId(publicId);
    if (!decoded || decoded.market !== auth.market) throw notFound();
    const db = this.databases.db(auth.market);
    const now = new Date();
    const penalty = await db.penalty.findUnique({
      where: { id: decoded.uuid },
      include: { appeal: true },
    });
    if (!penalty || penalty.userId !== auth.userId) throw notFound();
    if (penalty.appeal) throw error('alreadyAppealed', HttpStatus.CONFLICT);
    if (penalty.revokedAt) throw error('revoked', HttpStatus.CONFLICT);
    if (appealDeadline(penalty.createdAt, getMarketConfig(auth.market).penalties) <= now) {
      throw error('appealExpired', HttpStatus.CONFLICT);
    }
    try {
      await db.$transaction(async (tx) => {
        await tx.penaltyAppeal.create({
          data: { penaltyId: penalty.id, userId: auth.userId, statement, createdAt: now },
        });
        await this.audit.record(tx, auth.market, {
          action: AUDIT_ACTIONS.penaltyAppealed,
          actorId: auth.userId,
          targetId: penalty.id,
          meta,
        });
      });
    } catch (e) {
      if ((e as { code?: unknown } | null)?.code === 'P2002') {
        throw error('alreadyAppealed', HttpStatus.CONFLICT);
      }
      throw e;
    }
  }

  // --- Görevli ------------------------------------------------------------------------------

  /** Kullanıcının durumu, yaptırım geçmişi ve önerilen sonraki seviye. */
  async history(market: Market, userId: string, reason?: PenaltyReason, now = new Date()) {
    if (!UUID.test(userId)) throw notFound();
    const db = this.databases.db(market);
    const user = await db.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        status: true,
        restrictedUntil: true,
        createdAt: true,
        profile: { select: { displayName: true } },
      },
    });
    if (!user) throw notFound();
    const rows = await db.penalty.findMany({
      where: { userId },
      include: { appeal: true },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    const config = getMarketConfig(market).penalties;
    return {
      user: {
        id: user.id,
        displayName: user.profile?.displayName ?? null,
        status: user.status,
        until: user.restrictedUntil?.toISOString() ?? null,
        createdAt: user.createdAt.toISOString(),
      },
      suggested: suggestLevel(rows, reason, config, now),
      defaultDays: config.defaultDays,
      maxDays: config.maxDays,
      items: rows.map((p) => this.staffView(p, now)),
    };
  }

  async apply(
    market: Market,
    userId: string,
    input: ApplyInput,
    actor: AuthUser,
    meta: RequestMeta,
    now = new Date(),
  ) {
    await this.precheck(market, userId, input, actor);
    const penalty = await this.databases
      .db(market)
      .$transaction((tx) => this.issueIn(tx, market, userId, input, actor, meta, now));
    await this.afterIssue(market, penalty, now);
    return this.staffView({ ...penalty, appeal: null }, now);
  }

  /**
   * Görevli yaptırımının işlem dışı denetimi: kendine yaptırım, süre üst sınırı ve hesabın
   * durumu. DSA kararı (ADR-0065) ilanı reddetmeden önce bunu çağırır; işlem içinde yeniden
   * denetlenir.
   */
  async precheck(market: Market, userId: string, input: ApplyInput, actor: AuthUser) {
    if (!UUID.test(userId)) throw notFound();
    if (actor.market === market && actor.userId === userId) {
      throw error('self', HttpStatus.FORBIDDEN);
    }
    const config = getMarketConfig(market).penalties;
    if (input.days !== undefined && input.days > config.maxDays) {
      throw new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, {
        fields: [{ field: 'days', code: 'too_big' }],
      });
    }
    const user = await this.databases
      .db(market)
      .user.findUnique({ where: { id: userId }, select: { status: true } });
    if (!user) throw notFound();
    if (!(STANDING_STATUSES as readonly string[]).includes(user.status)) {
      throw error('userUnavailable', HttpStatus.CONFLICT);
    }
  }

  /** Görevli yaptırımını çağıranın işleminde kaydeder (DSA kararı aynı işlemde bağlar). */
  async issueIn(
    tx: Prisma.TransactionClient,
    market: Market,
    userId: string,
    input: ApplyInput,
    actor: AuthUser,
    meta: RequestMeta,
    now = new Date(),
  ): Promise<Penalty> {
    const config = getMarketConfig(market).penalties;
    const user = await tx.user.findUnique({ where: { id: userId }, select: { status: true } });
    if (!user) throw notFound();
    if (!(STANDING_STATUSES as readonly string[]).includes(user.status)) {
      throw error('userUnavailable', HttpStatus.CONFLICT);
    }
    if (input.listingId) {
      const listing = await tx.listing.findUnique({
        where: { id: input.listingId },
        select: { sellerId: true },
      });
      if (listing?.sellerId !== userId) throw error('listingMismatch', HttpStatus.BAD_REQUEST);
    }
    return this.standing.issue(
      tx,
      market,
      {
        userId,
        level: input.level,
        reason: input.reason,
        statement: input.statement,
        source: 'MODERATOR',
        endsAt: endsAtFor(input.level, input.days, config, now),
        listingId: input.listingId ?? null,
        dsaNoticeId: input.dsaNoticeId ?? null,
        issuedBy: { market: actor.market, userId: actor.userId },
        meta,
      },
      now,
    );
  }

  /** İşlem sonrası: askıya alma ve kapatmada ödenmemiş siparişler iptal, gerekçe bildirimi. */
  async afterIssue(market: Market, penalty: Penalty, now = new Date()) {
    if (penalty.level === 'SUSPENSION' || penalty.level === 'BAN') {
      await this.cancelUnpaid(market, penalty.userId, now);
    }
    await this.standing.notifyIssued(market, penalty);
  }

  /** Görevlinin yaptırımı kaldırması (hata, yeni bilgi); bekleyen itiraz da kapanır. */
  async revoke(
    market: Market,
    penaltyId: string,
    note: string,
    actor: AuthUser,
    meta: RequestMeta,
    now = new Date(),
  ) {
    if (!UUID.test(penaltyId)) throw notFound();
    const db = this.databases.db(market);
    await db.$transaction(async (tx) => {
      const { count } = await tx.penalty.updateMany({
        where: { id: penaltyId, revokedAt: null },
        data: {
          revokedAt: now,
          revokedById: actor.userId,
          revokedByMarket: actor.market,
          revokeNote: note,
        },
      });
      if (count === 0) {
        const exists = await tx.penalty.count({ where: { id: penaltyId } });
        throw exists ? error('revoked', HttpStatus.CONFLICT) : notFound();
      }
      const penalty = await tx.penalty.findUniqueOrThrow({ where: { id: penaltyId } });
      await tx.penaltyAppeal.updateMany({
        where: { penaltyId, status: 'PENDING' },
        data: {
          status: 'REVOKED',
          decisionNote: note,
          decidedAt: now,
          decidedById: actor.userId,
          decidedByMarket: actor.market,
        },
      });
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.penaltyRevoked,
        actorId: actor.userId,
        targetId: penalty.userId,
        meta,
        metadata: { penaltyId },
      });
      await this.standing.recompute(tx, market, penalty.userId, now);
    });
  }

  /** Bekleyen itirazlar: en eski önce. */
  async appealQueue(market: Market, page = 0) {
    const rows = await this.databases.db(market).penaltyAppeal.findMany({
      where: { status: 'PENDING' },
      include: { penalty: true },
      orderBy: { createdAt: 'asc' },
      skip: page * APPEAL_QUEUE_PAGE,
      take: APPEAL_QUEUE_PAGE + 1,
    });
    return {
      items: rows.slice(0, APPEAL_QUEUE_PAGE).map((a) => ({
        id: a.id,
        userId: a.userId,
        level: a.penalty.level,
        reason: a.penalty.reason,
        automated: a.penalty.source === 'AUTOMATED',
        penaltyCreatedAt: a.penalty.createdAt.toISOString(),
        createdAt: a.createdAt.toISOString(),
      })),
      hasMore: rows.length > APPEAL_QUEUE_PAGE,
    };
  }

  async appealDetail(market: Market, appealId: string, actor: AuthUser, now = new Date()) {
    if (!UUID.test(appealId)) throw notFound();
    const appeal = await this.databases.db(market).penaltyAppeal.findUnique({
      where: { id: appealId },
      include: { penalty: { include: { appeal: true } } },
    });
    if (!appeal) throw notFound();
    return {
      id: appeal.id,
      userId: appeal.userId,
      status: appeal.status,
      statement: appeal.statement,
      decisionNote: appeal.decisionNote,
      createdAt: appeal.createdAt.toISOString(),
      decidedAt: appeal.decidedAt?.toISOString() ?? null,
      penalty: this.staffView(appeal.penalty, now),
      /** Yaptırımı veren görevli karar veremez. */
      canDecide: appeal.status === 'PENDING' && !this.isIssuer(appeal.penalty, actor),
    };
  }

  async decideAppeal(
    market: Market,
    appealId: string,
    input: { readonly outcome: 'UPHELD' | 'REVOKED'; readonly note: string },
    actor: AuthUser,
    meta: RequestMeta,
    now = new Date(),
  ) {
    if (!UUID.test(appealId)) throw notFound();
    const db = this.databases.db(market);
    const penalty = await db.$transaction(async (tx) => {
      const appeal = await tx.penaltyAppeal.findUnique({
        where: { id: appealId },
        include: { penalty: true },
      });
      if (!appeal) throw notFound();
      if (this.isIssuer(appeal.penalty, actor)) throw error('sameReviewer', HttpStatus.FORBIDDEN);
      const { count } = await tx.penaltyAppeal.updateMany({
        where: { id: appealId, status: 'PENDING' },
        data: {
          status: input.outcome,
          decisionNote: input.note,
          decidedAt: now,
          decidedById: actor.userId,
          decidedByMarket: actor.market,
        },
      });
      if (count === 0) throw error('appealClosed', HttpStatus.CONFLICT);
      if (input.outcome === 'REVOKED') {
        await tx.penalty.updateMany({
          where: { id: appeal.penaltyId, revokedAt: null },
          data: {
            revokedAt: now,
            revokedById: actor.userId,
            revokedByMarket: actor.market,
            revokeNote: input.note,
          },
        });
        await this.standing.recompute(tx, market, appeal.userId, now);
      }
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.penaltyAppealDecided,
        actorId: actor.userId,
        targetId: appeal.userId,
        meta,
        metadata: { appealId, penaltyId: appeal.penaltyId, outcome: input.outcome },
      });
      return appeal.penalty;
    });
    await this.notifications.notifySafely(
      { market, userId: penalty.userId },
      {
        type: 'appealDecided',
        data: {
          penaltyId: encodeId(market, penalty.id),
          level: penalty.level,
          reason: penalty.reason,
          outcome: input.outcome,
        },
        now,
      },
    );
  }

  // --- Yardımcılar --------------------------------------------------------------------------

  private isIssuer(penalty: Penalty, actor: AuthUser): boolean {
    return penalty.issuedById === actor.userId && penalty.issuedByMarket === actor.market;
  }

  private staffView(p: PenaltyWithAppeal, now: Date) {
    return {
      id: p.id,
      level: p.level,
      reason: p.reason,
      statement: p.statement,
      source: p.source,
      listingId: p.listingId,
      dsaNoticeId: p.dsaNoticeId,
      startsAt: p.startsAt.toISOString(),
      endsAt: p.endsAt?.toISOString() ?? null,
      active: isActive(p, now),
      issuedById: p.issuedById,
      revokedAt: p.revokedAt?.toISOString() ?? null,
      revokeNote: p.revokeNote,
      createdAt: p.createdAt.toISOString(),
      appeal: p.appeal ? { id: p.appeal.id, ...appealView(p.appeal)! } : null,
    };
  }

  /**
   * Ödenmemiş siparişleri iptal eder (ilan ve stok serbest kalır). Biri uygulanamazsa (bu arada
   * ödendi) atlanır; ödenen sipariş emanette tamamlanır.
   */
  private async cancelUnpaid(market: Market, userId: string, now: Date): Promise<number> {
    const orders = await this.databases.db(market).order.findMany({
      where: {
        OR: [{ buyerId: userId }, { sellerId: userId }],
        status: { in: [...UNPAID_STATUSES] },
      },
      select: { id: true },
    });
    let cancelled = 0;
    for (const { id } of orders) {
      try {
        await this.transitions.apply(market, id, 'penaltyCancelled', { actor: 'SYSTEM', now });
        cancelled += 1;
      } catch (e) {
        this.logger.warn(`Sipariş iptal edilemedi (${id}): ${String(e)}`);
      }
    }
    return cancelled;
  }
}
