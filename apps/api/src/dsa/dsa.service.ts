import { getMarketConfig, localizedUrl, type DsaNoticeReason } from '@argus/config';
import { createTranslator } from '@argus/i18n';
import type { Locale, Market } from '@argus/types';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { TokenService } from '../auth/token.service.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import { ENV, perMarket, type Env } from '../config/env.js';
import type { RequestContext } from '../context/request-context.js';
import { normalizeEmail } from '../crypto/normalize.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { DsaNotice } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { PUBLIC_STATUSES, TRANSITIONS } from '../listings/listing-rules.js';
import { ListingsService, type REJECT_CODES } from '../listings/listings.service.js';
import { MailService } from '../mail/mail.service.js';
import { PenaltiesService, type ApplyInput } from '../penalties/penalties.service.js';
import { renderEmail, type EmailTemplate } from '../mail/templates.js';

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
export const DSA_QUEUE_PAGE = 50;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type DsaError = 'notFound' | 'tooMany' | 'invalidLink' | 'closed' | 'cannotRemove';
const error = (key: DsaError, status: HttpStatus) => new AppException(`dsa.errors.${key}`, status);
const notFound = () => error('notFound', HttpStatus.NOT_FOUND);

export interface NoticeInput {
  readonly listingId: string;
  readonly reason: DsaNoticeReason;
  readonly explanation: string;
  readonly name?: string | undefined;
  readonly email: string;
}

export interface ResolveInput {
  readonly decision: 'CONTENT_REMOVED' | 'NO_ACTION';
  readonly note: string;
  readonly rejectCode?: (typeof REJECT_CODES)[number] | undefined;
  /** İçerik kaldırılırken satıcıya verilen yaptırım (ADR-0065); bildirime bağlanır. */
  readonly penalty?: Omit<ApplyInput, 'listingId' | 'dsaNoticeId'> | undefined;
}

/**
 * Giriş yapmadan yasa dışı içerik bildirimi (DSA md. 16, Faz 7e, ADR-0048). Bildirim e-posta
 * bağlantısıyla onaylanınca moderatör kuyruğuna girer; alındı ve karar (md. 16/4-5) aynı adrese
 * gider. Yanıt bildirimin kabul edilip edilmediğini ele vermez; sınırlar IP ve e-posta başına.
 */
@Injectable()
export class DsaService {
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly databases: DatabaseRouter,
    private readonly pii: PiiCrypto,
    private readonly tokens: TokenService,
    private readonly mail: MailService,
    private readonly audit: AuditService,
    private readonly listings: ListingsService,
    private readonly penalties: PenaltiesService,
  ) {}

  async submit(ctx: RequestContext, input: NoticeInput, meta: RequestMeta, now = new Date()) {
    const { market, locale } = ctx;
    if (!UUID.test(input.listingId)) throw notFound();
    const db = this.databases.db(market);
    const listing = await db.listing.findUnique({
      where: { id: input.listingId },
      select: { status: true },
    });
    if (!listing || !PUBLIC_STATUSES.includes(listing.status)) throw notFound();
    const config = getMarketConfig(market).penalties.dsaNotices;
    const email = normalizeEmail(input.email);
    const emailHash = this.pii.hash(market, 'email', email);
    const recent = await db.dsaNotice.count({
      where: { reporterEmailHash: emailHash, createdAt: { gte: new Date(now.getTime() - DAY_MS) } },
    });
    if (recent >= config.perEmailPerDay) throw error('tooMany', HttpStatus.TOO_MANY_REQUESTS);

    const token = this.tokens.newOpaqueToken(market);
    await db.$transaction(async (tx) => {
      const notice = await tx.dsaNotice.create({
        data: {
          listingId: input.listingId,
          reason: input.reason,
          explanation: input.explanation,
          reporterName: input.name ?? null,
          reporterEmailHash: emailHash,
          reporterEmailEnc: this.pii.encrypt(market, email),
          locale,
          goodFaith: true,
          ipHash: this.pii.hash(market, 'ip', meta.ip),
          tokenHash: token.hash,
          tokenExpiresAt: new Date(now.getTime() + config.verifyHours * HOUR_MS),
          createdAt: now,
        },
      });
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.dsaNoticeSubmitted,
        targetId: notice.id,
        meta,
        metadata: { listingId: input.listingId, reason: input.reason },
      });
    });
    this.send(locale, email, input.name, 'dsaNoticeConfirm', {
      actionUrl: localizedUrl(this.baseUrl(market), locale, 'dsaConfirm', { token: token.token }),
      values: { hours: config.verifyHours },
    });
  }

  /** E-posta onayı: bildirim kuyruğa girer, bildirene alındı gider. */
  async confirm(token: string, meta: RequestMeta, now = new Date()): Promise<void> {
    const parsed = this.tokens.parseOpaqueToken(token);
    if (!parsed) throw error('invalidLink', HttpStatus.BAD_REQUEST);
    const { market, hash } = parsed;
    const db = this.databases.db(market);
    const notice = await db.$transaction(async (tx) => {
      const found = await tx.dsaNotice.findUnique({ where: { tokenHash: hash } });
      if (!found || found.status !== 'UNVERIFIED' || !found.tokenExpiresAt) return null;
      if (found.tokenExpiresAt <= now) return null;
      const { count } = await tx.dsaNotice.updateMany({
        where: { id: found.id, status: 'UNVERIFIED' },
        data: { status: 'OPEN', verifiedAt: now, tokenHash: null, tokenExpiresAt: null },
      });
      if (count === 0) return null;
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.dsaNoticeConfirmed,
        targetId: found.id,
        meta,
      });
      return found;
    });
    if (!notice) throw error('invalidLink', HttpStatus.BAD_REQUEST);
    this.sendTo(market, notice, 'dsaNoticeReceived', { values: { reference: shortRef(notice) } });
  }

  // --- Moderatör ----------------------------------------------------------------------------

  /** Onaylanmış, karar bekleyen bildirimler: en eski önce. */
  async queue(market: Market, page = 0) {
    const db = this.databases.db(market);
    const rows = await db.dsaNotice.findMany({
      where: { status: 'OPEN' },
      orderBy: { verifiedAt: 'asc' },
      skip: page * DSA_QUEUE_PAGE,
      take: DSA_QUEUE_PAGE + 1,
    });
    const slice = rows.slice(0, DSA_QUEUE_PAGE);
    const listings = await db.listing.findMany({
      where: { id: { in: slice.map((r) => r.listingId) } },
      select: { id: true, title: true, status: true },
    });
    const byId = new Map(listings.map((l) => [l.id, l]));
    return {
      items: slice.map((n) => ({
        id: n.id,
        reference: shortRef(n),
        reason: n.reason,
        listing: byId.get(n.listingId) ?? { id: n.listingId, title: null, status: null },
        verifiedAt: n.verifiedAt?.toISOString() ?? null,
      })),
      hasMore: rows.length > DSA_QUEUE_PAGE,
    };
  }

  async detail(market: Market, id: string) {
    if (!UUID.test(id)) throw notFound();
    const db = this.databases.db(market);
    const notice = await db.dsaNotice.findUnique({ where: { id } });
    if (!notice || notice.status === 'UNVERIFIED') throw notFound();
    const [listing, related, penalty] = await Promise.all([
      db.listing.findUnique({
        where: { id: notice.listingId },
        select: { id: true, title: true, status: true, sellerId: true },
      }),
      db.dsaNotice.count({
        where: { listingId: notice.listingId, status: { not: 'UNVERIFIED' }, id: { not: id } },
      }),
      db.penalty.findFirst({
        where: { dsaNoticeId: id },
        select: { id: true, userId: true, level: true, reason: true, revokedAt: true },
      }),
    ]);
    return {
      id: notice.id,
      reference: shortRef(notice),
      reason: notice.reason,
      explanation: notice.explanation,
      reporterName: notice.reporterName,
      locale: notice.locale,
      status: notice.status,
      decision: notice.decision,
      decisionNote: notice.decisionNote,
      decidedAt: notice.decidedAt?.toISOString() ?? null,
      verifiedAt: notice.verifiedAt?.toISOString() ?? null,
      createdAt: notice.createdAt.toISOString(),
      listing,
      relatedNotices: related,
      penalty: penalty
        ? {
            id: penalty.id,
            userId: penalty.userId,
            level: penalty.level,
            reason: penalty.reason,
            revokedAt: penalty.revokedAt?.toISOString() ?? null,
          }
        : null,
    };
  }

  /**
   * Karar: içerik kaldırılırsa ilan reddedilir (satıcı ret gerekçesini görür); bildirene karar
   * ve gerekçe e-postayla gider. Görevli isterse satıcıya yaptırımı da aynı kararda verir
   * (ADR-0065): yaptırım bildirimle aynı işlemde kaydedilir ve `dsaNoticeId` ile bağlanır.
   */
  async resolve(
    market: Market,
    id: string,
    input: ResolveInput,
    actor: AuthUser,
    meta: RequestMeta,
    now = new Date(),
  ) {
    if (!UUID.test(id)) throw notFound();
    const db = this.databases.db(market);
    const notice = await db.dsaNotice.findUnique({ where: { id } });
    if (!notice || notice.status === 'UNVERIFIED') throw notFound();
    if (notice.status !== 'OPEN') throw error('closed', HttpStatus.CONFLICT);
    if (input.penalty && input.decision !== 'CONTENT_REMOVED') {
      throw new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, {
        fields: [{ field: 'penalty', code: 'unexpected' }],
      });
    }
    const listing = await db.listing.findUnique({
      where: { id: notice.listingId },
      select: { status: true, sellerId: true },
    });
    if (input.decision === 'CONTENT_REMOVED') {
      if (!input.rejectCode) {
        throw new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, {
          fields: [{ field: 'rejectCode', code: 'invalid_type' }],
        });
      }
      // Yaptırım verilemeyecekse (kendi ilanı, kapalı hesap) ilan da reddedilmez.
      if (input.penalty) {
        if (!listing) throw error('cannotRemove', HttpStatus.CONFLICT);
        await this.penalties.precheck(market, listing.sellerId, input.penalty, actor);
      }
      const rejectable = (TRANSITIONS.reject as readonly string[]).includes(listing?.status ?? '');
      if (rejectable) {
        await this.listings.reject(
          market,
          notice.listingId,
          { code: input.rejectCode, note: input.note },
          actor,
          meta,
        );
      } else if (listing?.status !== 'REJECTED') {
        throw error('cannotRemove', HttpStatus.CONFLICT);
      }
    }
    const penalty = await db.$transaction(async (tx) => {
      const { count } = await tx.dsaNotice.updateMany({
        where: { id, status: 'OPEN' },
        data: {
          status: 'RESOLVED',
          decision: input.decision,
          decisionNote: input.note,
          decidedAt: now,
          decidedById: actor.userId,
          decidedByMarket: actor.market,
        },
      });
      if (count === 0) throw error('closed', HttpStatus.CONFLICT);
      const issued =
        input.penalty && listing
          ? await this.penalties.issueIn(
              tx,
              market,
              listing.sellerId,
              { ...input.penalty, listingId: notice.listingId, dsaNoticeId: id },
              actor,
              meta,
              now,
            )
          : null;
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.dsaNoticeResolved,
        actorId: actor.userId,
        targetId: id,
        meta,
        metadata: {
          decision: input.decision,
          listingId: notice.listingId,
          ...(issued ? { penaltyId: issued.id } : {}),
        },
      });
      return issued;
    });
    if (penalty) await this.penalties.afterIssue(market, penalty, now);
    this.sendTo(market, notice, 'dsaNoticeDecided', {
      values: { reference: shortRef(notice), decision: input.decision, note: input.note },
    });
  }

  // --- Yardımcılar --------------------------------------------------------------------------

  private baseUrl(market: Market): string {
    return perMarket(this.env, 'APP_BASE_URL', market);
  }

  private sendTo(
    market: Market,
    notice: DsaNotice,
    template: EmailTemplate,
    input: { readonly values: Record<string, string | number> },
  ) {
    const email = this.pii.decrypt(market, notice.reporterEmailEnc);
    this.send(notice.locale, email, notice.reporterName ?? undefined, template, input);
  }

  private send(
    locale: Locale,
    to: string,
    name: string | undefined,
    template: EmailTemplate,
    input: { readonly actionUrl?: string; readonly values: Record<string, string | number> },
  ) {
    const display = name ?? createTranslator(locale)('dsa.anonymousName');
    this.mail.sendInBackground({
      to,
      ...renderEmail(locale, template, { name: display, ...input }),
    });
  }
}

/** Bildirene verilen kısa başvuru numarası (kimliğin son 8 hanesi). */
export function shortRef(notice: Pick<DsaNotice, 'id'>): string {
  return notice.id.replace(/-/g, '').slice(-8).toUpperCase();
}
