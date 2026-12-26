import { getMarketConfig } from '@argus/config';
import { slugify } from '@argus/i18n';
import { decodeId, encodeId, listingSlugParam, type Locale, type Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import { Prisma, type ListingQuestion } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { normalizeLine, normalizeText, PUBLIC_STATUSES } from '../listings/listing-rules.js';
import { BlocksService } from '../messaging/blocks.service.js';
import { ModerationRulesService } from '../moderation/moderation-rules.service.js';
import { blocking, scanFields } from '../moderation/scanner.js';
import type { QuestionNotificationData } from '../notifications/notification-render.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { maskName } from '../reviews/review-rules.js';
import { REVIEW_REPORT_NOTE_MAX, type ReviewReportInput } from '../reviews/reviews.schemas.js';
import { HIDE_NOTE_MIN } from '../reviews/reviews.service.js';
import type { QuestionDecision } from './questions.schemas.js';

/** Herkese açık listede ve moderatör kuyruğunda bir sayfa. */
export const QUESTIONS_PAGE = 20;

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const notFound = () => new AppException('common.errors.notFound', HttpStatus.NOT_FOUND);
const iso = (date: Date | null) => date?.toISOString() ?? null;
const invalid = (field: string, code: string) =>
  new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, {
    fields: [{ field, code }],
  });

interface QuestionListing {
  readonly id: string;
  readonly title: string;
  readonly sellerId: string;
  readonly status: string;
}
type LocatedQuestion = ListingQuestion & { readonly listing: QuestionListing };

const LISTING_SELECT = { id: true, title: true, sellerId: true, status: true } as const;

/**
 * İlanda herkese açık soru ve cevap (giydirme e3, ADR-0108). Soruyu ilanın marketindeki, telefonu
 * doğrulanmış hesap sorar; satıcı bir kez cevaplar. İkisi de hemen yayınlanır, bu yüzden metin
 * katı taranır: iletişim bilgisi, engelleyen ve şüpheli ifade reddedilir. Şikâyet edilen soru
 * moderatör kuyruğuna düşer.
 */
@Injectable()
export class QuestionsService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly rules: ModerationRulesService,
    private readonly blocks: BlocksService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  /** İlanın yayındaki soruları, yeniden eskiye. Soranın adı maskelenir. */
  async list(market: Market, listingId: string, cursor?: string) {
    const listing = await this.publicListing(market, listingId);
    if (!getMarketConfig(market).questions.enabled) {
      return { enabled: false, count: 0, items: [], nextCursor: null };
    }
    const db = this.databases.db(market);
    const where = { listingId: listing.id, status: 'PUBLISHED' as const };
    const after = cursor ? decodeId(cursor) : undefined;
    const [count, rows] = await Promise.all([
      db.listingQuestion.count({ where }),
      db.listingQuestion.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: QUESTIONS_PAGE + 1,
        ...(after?.market === market && UUID.test(after.uuid)
          ? { cursor: { id: after.uuid }, skip: 1 }
          : {}),
      }),
    ]);
    const page = rows.slice(0, QUESTIONS_PAGE);
    const names = await this.displayNames(
      market,
      page.map((q) => q.askerId),
    );
    return {
      enabled: true,
      count,
      items: page.map((q) => this.view(market, q, names)),
      nextCursor: rows.length > QUESTIONS_PAGE ? encodeId(market, page.at(-1)!.id) : null,
    };
  }

  async ask(auth: AuthUser, locale: Locale, listingId: string, raw: string, now = new Date()) {
    const { market, userId } = auth;
    const config = this.enabledConfig(market);
    const listing = await this.publicListing(market, listingId);
    if (listing.sellerId === userId) {
      throw new AppException('question.errors.ownListing', HttpStatus.BAD_REQUEST);
    }
    if (listing.status !== 'ACTIVE') {
      throw new AppException('question.errors.notActive', HttpStatus.CONFLICT);
    }
    const db = this.databases.db(market);
    const user = await db.user.findUnique({ where: { id: userId }, select: { kycLevel: true } });
    // Mesaj göndermekle aynı güven eşiği.
    if ((user?.kycLevel ?? 0) < getMarketConfig(market).messaging.minKycLevel) {
      throw new AppException('question.errors.phoneRequired', HttpStatus.FORBIDDEN);
    }
    const { byA, byB } = await this.blocks.between(
      { market, userId },
      { market, userId: listing.sellerId },
    );
    if (byA || byB) throw new AppException('question.errors.blocked', HttpStatus.FORBIDDEN);
    const text = await this.checked(market, locale, raw, config.textMax);
    const question = await db.$transaction(async (tx) => {
      // Aynı anda gelen istekler sınırı birlikte geçmesin (ilan kotasıyla aynı kilit).
      await tx.$queryRaw(Prisma.sql`
        SELECT "id" FROM "User" WHERE "id" = ${userId}::uuid FOR UPDATE`);
      await this.assertRate(tx, market, userId, listing.id, now);
      return tx.listingQuestion.create({
        data: { listingId: listing.id, askerId: userId, text, locale, createdAt: now },
      });
    });
    await this.notifications.notifySafely(
      { market, userId: listing.sellerId },
      { type: 'questionReceived', data: this.notificationData(listing) },
    );
    return this.view(market, question, await this.displayNames(market, [userId]));
  }

  /** Satıcının tek cevabı; moderatör cevabı kaldırırsa yeniden cevaplayabilir. */
  async answer(auth: AuthUser, locale: Locale, publicId: string, raw: string, now = new Date()) {
    const question = await this.find(auth.market, publicId);
    if (question.listing.sellerId !== auth.userId || question.status !== 'PUBLISHED') {
      throw notFound();
    }
    const config = this.enabledConfig(auth.market);
    if (question.answer !== null) throw this.alreadyAnswered();
    const text = await this.checked(auth.market, locale, raw, config.answerMax);
    const db = this.databases.db(auth.market);
    const { count } = await db.listingQuestion.updateMany({
      where: { id: question.id, answer: null, status: 'PUBLISHED' },
      data: { answer: text, answeredAt: now },
    });
    if (count === 0) throw this.alreadyAnswered();
    if (question.askerId) {
      await this.notifications.notifySafely(
        { market: auth.market, userId: question.askerId },
        { type: 'questionAnswered', data: this.notificationData(question.listing) },
      );
    }
    return this.view(
      auth.market,
      { ...question, answer: text, answeredAt: now },
      await this.displayNames(auth.market, [question.askerId]),
    );
  }

  /**
   * Soru veya cevap şikâyeti: marketin oturum açmış kullanıcısı. Aynı anda tek açık şikâyet;
   * karara bağlanmış olan yeniden açılır (satıcı kaldırılan cevabın yerine yenisini yazabilir).
   */
  async report(
    auth: AuthUser,
    publicId: string,
    input: ReviewReportInput,
    now = new Date(),
  ): Promise<void> {
    const question = await this.find(auth.market, publicId);
    if (question.status !== 'PUBLISHED') throw notFound();
    // Soran, satıcının cevabını şikâyet edebilir; kendi cevapsız sorusunu edemez.
    if (question.askerId === auth.userId && question.answer === null) {
      throw new AppException('question.errors.ownQuestion', HttpStatus.BAD_REQUEST);
    }
    const note = normalizeLine(input.note ?? '');
    if (note.length > REVIEW_REPORT_NOTE_MAX) throw invalid('note', 'too_big');
    if (input.reason === 'OTHER' && note.length === 0) {
      throw new AppException('question.errors.reportNoteRequired', HttpStatus.BAD_REQUEST, {
        fields: [{ field: 'note', code: 'too_small' }],
      });
    }
    const db = this.databases.db(auth.market);
    const key = { questionId: question.id, reporterId: auth.userId };
    const content = { reason: input.reason, note: note || null };
    const { count } = await db.questionReport.updateMany({
      where: { ...key, status: { not: 'OPEN' } },
      data: { ...content, status: 'OPEN', handledById: null, handledAt: null, createdAt: now },
    });
    if (count > 0) return;
    try {
      await db.questionReport.create({ data: { ...key, ...content, createdAt: now } });
    } catch (error) {
      if ((error as { code?: unknown } | null)?.code === 'P2002') {
        throw new AppException('question.errors.alreadyReported', HttpStatus.CONFLICT);
      }
      throw error;
    }
  }

  // --- Moderatör kuyruğu ---------------------------------------------------------------------

  /** Açık şikâyeti olan sorular, en eskisi önce. */
  async queue(market: Market, page = 0) {
    const rows = await this.databases.db(market).listingQuestion.findMany({
      where: { reports: { some: { status: 'OPEN' } } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      skip: page * QUESTIONS_PAGE,
      take: QUESTIONS_PAGE + 1,
      include: {
        listing: { select: LISTING_SELECT },
        reports: {
          where: { status: 'OPEN' },
          select: { reason: true, note: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    const slice = rows.slice(0, QUESTIONS_PAGE);
    const names = await this.displayNames(
      market,
      slice.flatMap((q) => [q.askerId, q.listing.sellerId]),
    );
    const party = (userId: string) => ({
      id: encodeId(market, userId),
      name: names.get(userId) ?? null,
    });
    return {
      items: slice.map((q) => ({
        id: encodeId(market, q.id),
        text: q.text,
        locale: q.locale,
        answer: q.answer,
        listingTitle: q.listing.title,
        asker: q.askerId ? party(q.askerId) : null,
        seller: party(q.listing.sellerId),
        reports: q.reports.map((r) => ({
          reason: r.reason,
          note: r.note,
          createdAt: r.createdAt.toISOString(),
        })),
        createdAt: q.createdAt.toISOString(),
      })),
      nextPage: rows.length > QUESTIONS_PAGE ? page + 1 : null,
    };
  }

  /**
   * Moderatör kararı. PUBLISH: soru yayında kalır, şikâyetler reddedilir. HIDE: soru cevabıyla
   * gizlenir. REMOVE_ANSWER: yalnızca cevap silinir. Kaldıran kararda not zorunludur ve içeriği
   * kaldırılana gerekçe olarak gider (DSA md. 17): soran, cevap varsa satıcı da. Eski ekrandan
   * gelen karar (soru gizlenmiş, cevap değişmiş) reddedilir. Her karar denetim kaydına yazılır.
   */
  async decide(
    market: Market,
    publicId: string,
    decision: QuestionDecision,
    rawNote: string | undefined,
    actor: AuthUser,
    meta: RequestMeta,
    now = new Date(),
  ) {
    const question = await this.find(market, publicId);
    const db = this.databases.db(market);
    const openReports = await db.questionReport.count({
      where: { questionId: question.id, status: 'OPEN' },
    });
    if (decision === 'REMOVE_ANSWER' && question.answer === null) {
      throw new AppException('question.errors.noAnswer', HttpStatus.CONFLICT);
    }
    const stale = () => new AppException('question.errors.nothingToReview', HttpStatus.CONFLICT);
    if (question.status === 'HIDDEN' || (decision === 'PUBLISH' && openReports === 0)) {
      throw stale();
    }
    const note = rawNote ? normalizeLine(rawNote).slice(0, 500) || null : null;
    if (decision !== 'PUBLISH' && (note?.length ?? 0) < HIDE_NOTE_MIN) {
      throw invalid('note', 'too_small');
    }
    const moderation = {
      moderatedAt: now,
      moderatedById: actor.userId,
      moderatedByMarket: actor.market,
      moderationNote: note,
    };
    const status = decision === 'HIDE' ? ('HIDDEN' as const) : ('PUBLISHED' as const);
    await db.$transaction(async (tx) => {
      const { count } = await tx.listingQuestion.updateMany({
        where: { id: question.id, status: 'PUBLISHED', answer: question.answer },
        data:
          decision === 'REMOVE_ANSWER'
            ? { ...moderation, answer: null, answeredAt: null }
            : { ...moderation, status },
      });
      if (count === 0) throw stale();
      await tx.questionReport.updateMany({
        where: { questionId: question.id, status: 'OPEN' },
        data: {
          status: decision === 'PUBLISH' ? 'DISMISSED' : 'ACTIONED',
          handledById: actor.userId,
          handledAt: now,
        },
      });
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.questionModerated,
        actorId: actor.userId,
        targetId: question.id,
        meta,
        metadata: {
          decision,
          from: question.status,
          reports: openReports,
          ...(actor.market !== market ? { actorMarket: actor.market } : {}),
        },
      });
    });
    if (decision !== 'PUBLISH' && note) {
      const data = { ...this.notificationData(question.listing), note };
      if (decision === 'HIDE' && question.askerId) {
        await this.notifications.notifySafely(
          { market, userId: question.askerId },
          { type: 'questionHidden', data, now },
        );
      }
      if (question.answer !== null) {
        await this.notifications.notifySafely(
          { market, userId: question.listing.sellerId },
          { type: 'questionAnswerRemoved', data, now },
        );
      }
    }
    return { status, answer: decision === 'REMOVE_ANSWER' ? null : question.answer };
  }

  // --- Yardımcılar ---------------------------------------------------------------------------

  private enabledConfig(market: Market) {
    const config = getMarketConfig(market).questions;
    if (!config.enabled) throw new AppException('question.errors.disabled', HttpStatus.FORBIDDEN);
    return config;
  }

  private alreadyAnswered() {
    return new AppException('question.errors.alreadyAnswered', HttpStatus.CONFLICT);
  }

  /** İlan sayfasıyla aynı kural: herkese açık durumda ve satıcısı etkin. */
  private async publicListing(market: Market, id: string): Promise<QuestionListing> {
    if (!UUID.test(id)) throw notFound();
    const listing = await this.databases.db(market).listing.findUnique({
      where: { id },
      select: { ...LISTING_SELECT, seller: { select: { status: true } } },
    });
    if (!listing || !PUBLIC_STATUSES.includes(listing.status)) throw notFound();
    if (listing.seller.status !== 'ACTIVE' && listing.seller.status !== 'RESTRICTED') {
      throw notFound();
    }
    return listing;
  }

  /** Soru yalnızca kendi marketinde bulunur; başka marketin kimliği 404. */
  private async find(market: Market, publicId: string): Promise<LocatedQuestion> {
    const decoded = decodeId(publicId);
    if (!decoded || decoded.market !== market || !UUID.test(decoded.uuid)) throw notFound();
    const question = await this.databases.db(market).listingQuestion.findUnique({
      where: { id: decoded.uuid },
      include: { listing: { select: LISTING_SELECT } },
    });
    if (!question) throw notFound();
    return question;
  }

  /** Dakikalık ve günlük soru sınırı; aynı ilanda cevap bekleyen soru sınırı. */
  private async assertRate(
    tx: Prisma.TransactionClient,
    market: Market,
    askerId: string,
    listingId: string,
    now: Date,
  ) {
    const config = getMarketConfig(market).questions;
    const since = (ms: number) => ({
      where: { askerId, createdAt: { gte: new Date(now.getTime() - ms) } },
    });
    const [minute, day, open] = await Promise.all([
      tx.listingQuestion.count(since(MINUTE_MS)),
      tx.listingQuestion.count(since(DAY_MS)),
      tx.listingQuestion.count({
        where: { askerId, listingId, answer: null, status: 'PUBLISHED' },
      }),
    ]);
    if (minute >= config.perMinute || day >= config.perDay) {
      throw new AppException('question.errors.tooMany', HttpStatus.TOO_MANY_REQUESTS);
    }
    if (open >= config.maxOpenPerListing) {
      throw new AppException('question.errors.tooManyOpen', HttpStatus.CONFLICT);
    }
  }

  /** Normalleştirme, uzunluk ve tarama. Eşleşen ifade söylenmez. */
  private async checked(market: Market, locale: Locale, raw: string, max: number) {
    const text = normalizeText(raw);
    if (text.length === 0) throw invalid('text', 'too_small');
    if (text.length > max) throw invalid('text', 'too_big');
    const scan = scanFields([{ field: 'text', text }], locale, await this.rules.ruleSet(market));
    const block = blocking(scan);
    if (block?.type === 'contact') {
      throw new AppException('question.errors.contactInfo', HttpStatus.BAD_REQUEST, {
        values: { kind: block.kind },
        fields: [{ field: 'text', code: 'contact_info' }],
      });
    }
    if (block || scan.terms.length > 0) {
      throw new AppException('question.errors.prohibited', HttpStatus.BAD_REQUEST, {
        fields: [{ field: 'text', code: 'prohibited' }],
      });
    }
    return text;
  }

  private view(market: Market, q: ListingQuestion, names: ReadonlyMap<string, string>) {
    return {
      id: encodeId(market, q.id),
      text: q.text,
      locale: q.locale,
      /** Silinen hesapta null. */
      author: q.askerId ? maskName(names.get(q.askerId) ?? '') : null,
      createdAt: q.createdAt.toISOString(),
      answer: q.answer,
      answeredAt: iso(q.answeredAt),
    };
  }

  private notificationData(listing: QuestionListing): QuestionNotificationData {
    return {
      listing: listingSlugParam(slugify(listing.title), listing.id),
      listingTitle: listing.title,
    };
  }

  private async displayNames(market: Market, userIds: readonly (string | null)[]) {
    const ids = [...new Set(userIds.filter((id): id is string => id !== null))];
    if (ids.length === 0) return new Map<string, string>();
    const profiles = await this.databases.db(market).profile.findMany({
      where: { userId: { in: ids } },
      select: { userId: true, displayName: true },
    });
    return new Map(profiles.map((p) => [p.userId, p.displayName]));
  }
}
