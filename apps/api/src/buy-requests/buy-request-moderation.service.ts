import { decodeId, encodeId, type Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { normalizeLine } from '../listings/listing-rules.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { REVIEW_REPORT_NOTE_MAX, type ReviewReportInput } from '../reviews/reviews.schemas.js';
import { HIDE_NOTE_MIN } from '../reviews/reviews.service.js';
import type { BuyRequestDecision } from './buy-requests.schemas.js';

/** Moderatör kuyruğunda bir sayfa. */
export const BUY_REQUEST_QUEUE_PAGE = 20;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const notFound = () => new AppException('common.errors.notFound', HttpStatus.NOT_FOUND);
const invalid = (field: string, code: string) =>
  new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, {
    fields: [{ field, code }],
  });

/** Alım ilanı şikâyeti ve moderatör kararı (ADR-0134); soru moderasyonuyla aynı kurallar. */
@Injectable()
export class BuyRequestModerationService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  /** Marketin oturum açmış kullanıcısı şikâyet eder. Karara bağlanmış şikâyet yeniden açılır. */
  async report(
    auth: AuthUser,
    publicId: string,
    input: ReviewReportInput,
    now = new Date(),
  ): Promise<void> {
    const request = await this.find(auth.market, publicId);
    if (request.status === 'HIDDEN') throw notFound();
    if (request.buyerId === auth.userId) {
      throw new AppException('buyRequest.errors.ownRequest', HttpStatus.BAD_REQUEST);
    }
    const note = normalizeLine(input.note ?? '');
    if (note.length > REVIEW_REPORT_NOTE_MAX) throw invalid('note', 'too_big');
    if (input.reason === 'OTHER' && note.length === 0) {
      throw new AppException('buyRequest.errors.reportNoteRequired', HttpStatus.BAD_REQUEST, {
        fields: [{ field: 'note', code: 'too_small' }],
      });
    }
    const db = this.databases.db(auth.market);
    const key = { requestId: request.id, reporterId: auth.userId };
    const content = { reason: input.reason, note: note || null };
    const { count } = await db.buyRequestReport.updateMany({
      where: { ...key, status: { not: 'OPEN' } },
      data: { ...content, status: 'OPEN', handledById: null, handledAt: null, createdAt: now },
    });
    if (count > 0) return;
    try {
      await db.buyRequestReport.create({ data: { ...key, ...content, createdAt: now } });
    } catch (error) {
      if ((error as { code?: unknown } | null)?.code === 'P2002') {
        throw new AppException('buyRequest.errors.alreadyReported', HttpStatus.CONFLICT);
      }
      throw error;
    }
  }

  /** Açık şikâyeti olan alım ilanları, en eskisi önce. */
  async queue(market: Market, page = 0) {
    const rows = await this.databases.db(market).buyRequest.findMany({
      where: { reports: { some: { status: 'OPEN' } } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      skip: page * BUY_REQUEST_QUEUE_PAGE,
      take: BUY_REQUEST_QUEUE_PAGE + 1,
      include: {
        buyer: { select: { profile: { select: { displayName: true } } } },
        reports: {
          where: { status: 'OPEN' },
          select: { reason: true, note: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    return {
      items: rows.slice(0, BUY_REQUEST_QUEUE_PAGE).map((row) => ({
        id: encodeId(market, row.id),
        title: row.title,
        description: row.description,
        locale: row.locale,
        buyer: {
          id: encodeId(market, row.buyerId),
          name: row.buyer.profile?.displayName ?? null,
        },
        reports: row.reports.map((report) => ({
          reason: report.reason,
          note: report.note,
          createdAt: report.createdAt.toISOString(),
        })),
        createdAt: row.createdAt.toISOString(),
      })),
      nextPage: rows.length > BUY_REQUEST_QUEUE_PAGE ? page + 1 : null,
    };
  }

  /**
   * PUBLISH: yayında kalır, şikâyetler reddedilir. HIDE: gizlenir; not zorunludur ve sahibine
   * gerekçe olarak gider (DSA md. 17). Her karar denetim kaydına yazılır.
   */
  async decide(
    market: Market,
    publicId: string,
    decision: BuyRequestDecision,
    rawNote: string | undefined,
    actor: AuthUser,
    meta: RequestMeta,
    now = new Date(),
  ) {
    const request = await this.find(market, publicId);
    const db = this.databases.db(market);
    const reports = await db.buyRequestReport.count({
      where: { requestId: request.id, status: 'OPEN' },
    });
    const stale = () => new AppException('buyRequest.errors.nothingToReview', HttpStatus.CONFLICT);
    if (request.status === 'HIDDEN' || (decision === 'PUBLISH' && reports === 0)) throw stale();
    const note = rawNote ? normalizeLine(rawNote).slice(0, 500) || null : null;
    if (decision === 'HIDE' && (note?.length ?? 0) < HIDE_NOTE_MIN) {
      throw invalid('note', 'too_small');
    }
    await db.$transaction(async (tx) => {
      const { count } = await tx.buyRequest.updateMany({
        where: { id: request.id, status: request.status },
        data: {
          ...(decision === 'HIDE' ? { status: 'HIDDEN' as const } : {}),
          moderatedAt: now,
          moderatedById: actor.userId,
          moderatedByMarket: actor.market,
          moderationNote: note,
        },
      });
      if (count === 0) throw stale();
      await tx.buyRequestReport.updateMany({
        where: { requestId: request.id, status: 'OPEN' },
        data: {
          status: decision === 'PUBLISH' ? 'DISMISSED' : 'ACTIONED',
          handledById: actor.userId,
          handledAt: now,
        },
      });
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.buyRequestModerated,
        actorId: actor.userId,
        targetId: request.id,
        meta,
        metadata: {
          decision,
          from: request.status,
          reports,
          ...(actor.market !== market ? { actorMarket: actor.market } : {}),
        },
      });
    });
    if (decision === 'HIDE' && note) {
      await this.notifications.notifySafely(
        { market, userId: request.buyerId },
        {
          type: 'buyRequestHidden',
          data: { requestId: publicId, requestTitle: request.title, note },
          now,
        },
      );
    }
    return { status: decision === 'HIDE' ? ('HIDDEN' as const) : request.status };
  }

  private async find(market: Market, publicId: string) {
    const decoded = decodeId(publicId);
    if (!decoded || decoded.market !== market || !UUID.test(decoded.uuid)) throw notFound();
    const request = await this.databases
      .db(market)
      .buyRequest.findUnique({ where: { id: decoded.uuid } });
    if (!request) throw notFound();
    return request;
  }
}
