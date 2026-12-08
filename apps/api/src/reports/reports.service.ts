import { getMarketConfig } from '@argus/config';
import type { Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { UUID } from '../catalog/catalog.service.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import type { Prisma } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { normalizeLine, PUBLIC_STATUSES } from '../listings/listing-rules.js';
import { ListingsService } from '../listings/listings.service.js';
import { REPORT_NOTE_MAX, type ReportReason } from './reports.schemas.js';

type Tx = Prisma.TransactionClient;

/** Moderatör kuyruğunda bir sayfadaki ilan sayısı. */
export const REPORT_QUEUE_PAGE = 50;
/** Eşik işaretinin kodu (`ListingFlag.code`). */
export const REPORT_FLAG_CODE = 'REPORTS';

const notFound = () => new AppException('listing.errors.notFound', HttpStatus.NOT_FOUND);

/**
 * İlan şikâyetleri (Faz 2e; anonim DSA bildirimi Faz 7). Bir kullanıcının aynı ilana tek açık
 * şikâyeti olur. Farklı kullanıcılardan açık şikâyet sayısı market eşiğine ulaşınca ilan
 * `REPORT` işareti alır; ilan yayında kalır, otomatik gizleme yapılmaz.
 */
@Injectable()
export class ReportsService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly listings: ListingsService,
    private readonly audit: AuditService,
  ) {}

  async report(
    auth: AuthUser,
    listingId: string,
    input: { readonly reason: ReportReason; readonly note?: string | undefined },
  ): Promise<void> {
    if (!UUID.test(listingId)) throw notFound();
    const note = normalizeLine(input.note ?? '');
    if (note.length > REPORT_NOTE_MAX) {
      throw new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, {
        fields: [{ field: 'note', code: 'too_big' }],
      });
    }
    if (input.reason === 'OTHER' && note.length === 0) {
      throw new AppException('listing.reports.errors.noteRequired', HttpStatus.BAD_REQUEST, {
        fields: [{ field: 'note', code: 'too_small' }],
      });
    }
    const db = this.databases.db(auth.market);
    const listing = await db.listing.findUnique({
      where: { id: listingId },
      select: { status: true, sellerId: true },
    });
    if (!listing || !PUBLIC_STATUSES.includes(listing.status)) throw notFound();
    if (listing.sellerId === auth.userId) {
      throw new AppException('listing.reports.errors.ownListing', HttpStatus.CONFLICT);
    }
    const threshold = getMarketConfig(auth.market).listing.reportThreshold;
    try {
      await db.$transaction(async (tx) => {
        await tx.listingReport.create({
          data: { listingId, reporterId: auth.userId, reason: input.reason, note: note || null },
        });
        const open = await tx.listingReport.count({ where: { listingId, status: 'OPEN' } });
        if (open >= threshold) await this.flag(tx, listingId);
      });
    } catch (error) {
      // Kısmi benzersiz dizin: kullanıcının bu ilana açık şikâyeti zaten var.
      if ((error as { code?: unknown } | null)?.code === 'P2002') {
        throw new AppException('listing.reports.errors.alreadyReported', HttpStatus.CONFLICT);
      }
      throw error;
    }
  }

  /** Eşik işareti (açık olanı varsa yenisi açılmaz). */
  private async flag(tx: Tx, listingId: string): Promise<void> {
    const existing = await tx.listingFlag.findFirst({
      where: { listingId, source: 'REPORT', resolvedAt: null },
      select: { id: true },
    });
    if (existing) return;
    await tx.listingFlag.create({
      data: { listingId, source: 'REPORT', code: REPORT_FLAG_CODE },
    });
    await this.recount(tx, listingId);
  }

  private async recount(tx: Tx, listingId: string): Promise<void> {
    const open = await tx.listingFlag.count({ where: { listingId, resolvedAt: null } });
    await tx.listing.updateMany({ where: { id: listingId }, data: { openFlags: open } });
  }

  // --- Moderatör ----------------------------------------------------------------------------

  /** Açık şikâyeti olan ilanlar: en çok şikâyet alan önce. */
  async queue(market: Market, page = 0) {
    const db = this.databases.db(market);
    const groups = await db.listingReport.groupBy({
      by: ['listingId'],
      where: { status: 'OPEN' },
      _count: { _all: true },
      _max: { createdAt: true },
      orderBy: [{ _count: { listingId: 'desc' } }, { _max: { createdAt: 'desc' } }],
      skip: page * REPORT_QUEUE_PAGE,
      take: REPORT_QUEUE_PAGE + 1,
    });
    const slice = groups.slice(0, REPORT_QUEUE_PAGE);
    const ids = slice.map((g) => g.listingId);
    const [rows, reasons] = await Promise.all([
      db.listing.findMany({ where: { id: { in: ids } } }),
      db.listingReport.groupBy({
        by: ['listingId', 'reason'],
        where: { status: 'OPEN', listingId: { in: ids } },
        _count: { _all: true },
      }),
    ]);
    const byId = new Map(rows.map((r) => [r.id, r]));
    const cards = new Map(
      (await this.listings.cards(market, getMarketConfig(market).defaultLocale, rows)).map((c) => [
        c.id,
        c,
      ]),
    );
    return {
      items: slice
        .filter((g) => byId.has(g.listingId))
        .map((g) => ({
          listing: cards.get(g.listingId)!,
          sellerId: byId.get(g.listingId)!.sellerId,
          openFlags: byId.get(g.listingId)!.openFlags,
          openReports: g._count._all,
          lastReportedAt: g._max.createdAt?.toISOString() ?? null,
          reasons: Object.fromEntries(
            reasons
              .filter((r) => r.listingId === g.listingId)
              .map((r) => [r.reason, r._count._all]),
          ),
        })),
      nextPage: groups.length > REPORT_QUEUE_PAGE ? page + 1 : null,
    };
  }

  /** Bir ilanın bütün şikâyetleri (açık ve kapanmış), en yenisi önce. */
  async forListing(market: Market, listingId: string) {
    if (!UUID.test(listingId)) throw notFound();
    const rows = await this.databases.db(market).listingReport.findMany({
      where: { listingId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 200,
    });
    return {
      items: rows.map((r) => ({
        id: r.id,
        reporterId: r.reporterId,
        reason: r.reason,
        note: r.note,
        status: r.status,
        handledById: r.handledById,
        handledAt: r.handledAt?.toISOString() ?? null,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  /**
   * Açık şikâyetleri kapatır. DISMISSED: ilan uygun bulundu (eşik işareti onaylanır).
   * ACTIONED: moderatör ilanı ayrıca reddetti veya düzeltti (işaret reddedilir).
   */
  async resolve(
    market: Market,
    listingId: string,
    decision: 'ACTIONED' | 'DISMISSED',
    actor: AuthUser,
    meta: RequestMeta,
  ): Promise<{ resolved: number }> {
    if (!UUID.test(listingId)) throw notFound();
    const db = this.databases.db(market);
    return db.$transaction(async (tx) => {
      const now = new Date();
      const { count } = await tx.listingReport.updateMany({
        where: { listingId, status: 'OPEN' },
        data: { status: decision, handledById: actor.userId, handledAt: now },
      });
      if (count === 0) throw notFound();
      await tx.listingFlag.updateMany({
        where: { listingId, source: 'REPORT', resolvedAt: null },
        data: {
          resolution: decision === 'DISMISSED' ? 'APPROVED' : 'REJECTED',
          resolvedAt: now,
          resolvedById: actor.userId,
        },
      });
      await this.recount(tx, listingId);
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.listingReportsResolved,
        actorId: actor.userId,
        targetId: listingId,
        meta,
        metadata: {
          decision,
          reports: String(count),
          ...(actor.market !== market ? { actorMarket: actor.market } : {}),
        },
      });
      return { resolved: count };
    });
  }
}
