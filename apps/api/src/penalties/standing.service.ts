import { getMarketConfig, type PenaltyLevel, type PenaltyReason } from '@argus/config';
import { encodeId, type Market } from '@argus/types';
import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS } from '../auth/auth.types.js';
import type { RequestMeta } from '../common/request-meta.js';
import type { Penalty, Prisma } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { isTimed, STANDING_STATUSES, standingOf, type StandingStatus } from './penalty-rules.js';

const DAY_MS = 86_400_000;
const SWEEP_BATCH = 200;

export interface IssueInput {
  readonly userId: string;
  readonly level: PenaltyLevel;
  readonly reason: PenaltyReason;
  readonly statement?: string | null;
  readonly source: 'MODERATOR' | 'AUTOMATED';
  readonly endsAt: Date | null;
  readonly listingId?: string | null;
  readonly dsaNoticeId?: string | null;
  readonly issuedBy?: { readonly market: Market; readonly userId: string } | null;
  readonly meta?: RequestMeta | undefined;
}

export interface StandingChange {
  readonly from: StandingStatus;
  readonly to: StandingStatus;
}

const isStanding = (status: string): status is StandingStatus =>
  (STANDING_STATUSES as readonly string[]).includes(status);

/**
 * Hesap durumu yaptırım kayıtlarından hesaplanır (Faz 7e, ADR-0048): durum ve bitişi yalnızca
 * burada yazılır. Mesajlaşmanın otomatik kısıtlaması (ADR-0025) da buradan geçer.
 */
@Injectable()
export class StandingService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Yaptırımı kaydeder ve durumu yeniden hesaplar (çağıranın işleminde). */
  async issue(
    tx: Prisma.TransactionClient,
    market: Market,
    input: IssueInput,
    now = new Date(),
  ): Promise<Penalty> {
    const penalty = await tx.penalty.create({
      data: {
        userId: input.userId,
        level: input.level,
        reason: input.reason,
        statement: input.statement ?? null,
        source: input.source,
        listingId: input.listingId ?? null,
        dsaNoticeId: input.dsaNoticeId ?? null,
        startsAt: now,
        endsAt: isTimed(input.level) ? input.endsAt : null,
        issuedById: input.issuedBy?.userId ?? null,
        issuedByMarket: input.issuedBy?.market ?? null,
        createdAt: now,
      },
    });
    await this.audit.record(tx, market, {
      action: AUDIT_ACTIONS.penaltyApplied,
      actorId: input.issuedBy?.userId,
      targetId: input.userId,
      meta: input.meta,
      metadata: {
        penaltyId: penalty.id,
        level: penalty.level,
        reason: penalty.reason,
        source: penalty.source,
        endsAt: penalty.endsAt?.toISOString() ?? null,
      },
    });
    await this.recompute(tx, market, input.userId, now);
    return penalty;
  }

  /**
   * Durumu etkin yaptırımlardan yeniden hesaplar. Önce kullanıcı satırı kilitlenir: eşzamanlı iki
   * yaptırım birbirinin kaydını görerek yazar. Silme sürecindeki hesaba dokunulmaz.
   */
  async recompute(
    tx: Prisma.TransactionClient,
    market: Market,
    userId: string,
    now = new Date(),
  ): Promise<StandingChange | null> {
    const { count } = await tx.user.updateMany({
      where: { id: userId, status: { in: [...STANDING_STATUSES] } },
      data: { updatedAt: now },
    });
    if (count === 0) return null;
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { status: true, restrictedUntil: true },
    });
    if (!user || !isStanding(user.status)) return null;
    const rows = await tx.penalty.findMany({
      where: { userId, revokedAt: null, level: { not: 'WARNING' } },
    });
    const next = standingOf(rows, now);
    const sameUntil = (next.until?.getTime() ?? null) === (user.restrictedUntil?.getTime() ?? null);
    if (next.status === user.status && sameUntil) return null;
    await tx.user.update({
      where: { id: userId },
      data: { status: next.status, restrictedUntil: next.until },
    });
    if (next.status === user.status) return null;
    await this.audit.record(tx, market, {
      action: AUDIT_ACTIONS.accountStandingChanged,
      targetId: userId,
      metadata: { from: user.status, to: next.status },
    });
    return { from: user.status, to: next.status };
  }

  /** Süresi dolan durumu kendi işleminde yeniden hesaplar. */
  async refresh(market: Market, userId: string, now = new Date()) {
    return this.databases.db(market).$transaction((tx) => this.recompute(tx, market, userId, now));
  }

  /**
   * Zamanlayıcı taraması: süresi dolan kısıtlama ve askıya almalar kalkar (ilanlar yeniden
   * görünür). Kaldırılan hesap sayısını döner.
   */
  async sweep(market: Market, now = new Date()): Promise<number> {
    const due = await this.databases.db(market).user.findMany({
      where: { status: { in: ['RESTRICTED', 'SUSPENDED'] }, restrictedUntil: { lte: now } },
      select: { id: true },
      take: SWEEP_BATCH,
    });
    let lifted = 0;
    for (const { id } of due) {
      if (await this.refresh(market, id, now)) lifted += 1;
    }
    return lifted;
  }

  /** Gerekçe bildirimi (DSA md. 17): seviye, gerekçe, süre ve itiraz süresi. */
  async notifyIssued(market: Market, penalty: Penalty): Promise<void> {
    const config = getMarketConfig(market).penalties;
    const days = penalty.endsAt
      ? Math.max(1, Math.round((penalty.endsAt.getTime() - penalty.startsAt.getTime()) / DAY_MS))
      : 0;
    await this.notifications.notifySafely(
      { market, userId: penalty.userId },
      {
        type: 'penaltyApplied',
        data: {
          penaltyId: encodeId(market, penalty.id),
          level: penalty.level,
          reason: penalty.reason,
          source: penalty.source,
          days,
          appealDays: config.appealDays,
        },
        now: penalty.createdAt,
      },
    );
  }
}
