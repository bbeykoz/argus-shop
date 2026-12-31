import type { Market } from '@argus/types';
import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { PENDING_VIDEOS } from '../listing-videos/listing-videos.service.js';
import { HELD_STATUSES } from '../risk/risk-review.service.js';
import type { StaffRole } from '../staff/staff.guard.js';

type Db = ReturnType<DatabaseRouter['db']>;

interface WorkQueue {
  readonly key: string;
  readonly role: StaffRole;
  /** Kuyruk ekranının açık görünümüyle aynı koşul. */
  readonly count: (db: Db) => Promise<number>;
}

/** Panelin iş kuyrukları; anahtarlar panel menüsündeki adlarla aynıdır. */
export const WORK_QUEUES: readonly WorkQueue[] = [
  {
    key: 'moderation',
    role: 'MODERATOR',
    count: (db) => db.listing.count({ where: { status: 'PENDING_REVIEW' } }),
  },
  {
    key: 'videos',
    role: 'MODERATOR',
    count: (db) => db.listingVideo.count({ where: PENDING_VIDEOS }),
  },
  {
    // Kuyruk ilan başına bir satırdır: aynı ilanın on şikâyeti tek iştir.
    key: 'reports',
    role: 'MODERATOR',
    count: async (db) =>
      (await db.listingReport.groupBy({ by: ['listingId'], where: { status: 'OPEN' } })).length,
  },
  {
    key: 'messageReports',
    role: 'MODERATOR',
    count: (db) => db.messageReport.count({ where: { status: 'OPEN' } }),
  },
  {
    key: 'reviews',
    role: 'MODERATOR',
    count: (db) =>
      db.review.count({
        where: { OR: [{ status: 'PENDING' }, { reports: { some: { status: 'OPEN' } } }] },
      }),
  },
  {
    key: 'questions',
    role: 'MODERATOR',
    count: (db) => db.listingQuestion.count({ where: { reports: { some: { status: 'OPEN' } } } }),
  },
  {
    key: 'buyRequests',
    role: 'MODERATOR',
    count: (db) => db.buyRequest.count({ where: { reports: { some: { status: 'OPEN' } } } }),
  },
  {
    key: 'penaltyAppeals',
    role: 'MODERATOR',
    count: (db) => db.penaltyAppeal.count({ where: { status: 'PENDING' } }),
  },
  {
    key: 'dsaNotices',
    role: 'MODERATOR',
    count: (db) => db.dsaNotice.count({ where: { status: 'OPEN' } }),
  },
  {
    key: 'support',
    role: 'SUPPORT',
    count: (db) => db.supportTicket.count({ where: { status: 'OPEN' } }),
  },
  {
    key: 'mediation',
    role: 'SUPPORT',
    count: (db) => db.order.count({ where: { mediated: true, status: 'PAID', supportId: null } }),
  },
  {
    key: 'disputes',
    role: 'ARBITER',
    count: (db) => db.dispute.count({ where: { status: 'IN_ARBITRATION' } }),
  },
  {
    key: 'risk',
    role: 'RISK',
    count: (db) =>
      db.order.count({
        where: {
          riskHoldAt: { not: null },
          riskReviewedAt: null,
          status: { in: [...HELD_STATUSES] },
          payoutReleasedAt: null,
        },
      }),
  },
  {
    key: 'phishing',
    role: 'RISK',
    count: (db) => db.phishingDomain.count({ where: { status: 'NEW' } }),
  },
  {
    key: 'businessReviews',
    role: 'RISK',
    count: (db) => db.businessProfile.count({ where: { status: 'PENDING' } }),
  },
  {
    key: 'withdrawals',
    role: 'FINANCE',
    count: (db) => db.withdrawal.count({ where: { status: 'REVIEW' } }),
  },
  {
    key: 'paymentCommands',
    role: 'FINANCE',
    count: (db) => db.paymentCommand.count({ where: { status: 'FAILED' } }),
  },
  {
    key: 'reconciliation',
    role: 'FINANCE',
    count: (db) => db.reconciliationIssue.count({ where: { resolvedAt: null } }),
  },
];

/** Panel özeti: personelin rolüne göre bekleyen iş sayıları (vitrin 3). */
@Injectable()
export class WorkQueuesService {
  constructor(private readonly databases: DatabaseRouter) {}

  async counts(market: Market, auth: AuthUser) {
    const staff = await this.databases.db(auth.market).user.findUnique({
      where: { id: auth.userId },
      select: { staffRoles: true },
    });
    const roles = staff?.staffRoles ?? [];
    const visible = WORK_QUEUES.filter((q) => roles.includes('ADMIN') || roles.includes(q.role));
    const db = this.databases.db(market);
    const items = await Promise.all(
      visible.map(async (q) => ({ key: q.key, count: await q.count(db) })),
    );
    return { items };
  }
}
