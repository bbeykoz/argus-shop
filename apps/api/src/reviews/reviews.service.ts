import { getMarketConfig } from '@argus/config';
import { decodeId, encodeId, type Locale, type Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import type { Order, Prisma, Review } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { normalizeLine, normalizeText } from '../listings/listing-rules.js';
import { ModerationRulesService } from '../moderation/moderation-rules.service.js';
import { blocking, scanFields } from '../moderation/scanner.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { orderNotificationData } from '../orders/order-notifier.service.js';
import { editableUntil, maskName, reviewDeadline } from './review-rules.js';
import { ReviewPhotosService, type ReviewPhotoData } from './review-photos.service.js';
import { ReviewStatsService } from './review-stats.service.js';
import {
  REVIEW_REPORT_NOTE_MAX,
  type ReviewDecision,
  type ReviewInput,
  type ReviewReportInput,
} from './reviews.schemas.js';

/** Herkese açık listede ve moderatör kuyruğunda bir sayfa. */
export const REVIEWS_PAGE = 20;

/** Listenin başındaki fotoğraf şeridi. */
export const REVIEW_GALLERY = 12;

export interface ReviewListFilter {
  readonly rating?: number | undefined;
  /** Yalnızca fotoğraflı yorumlar. */
  readonly photos?: boolean | undefined;
  /** Yalnızca bu ilanın alıcıları. */
  readonly listing?: string | undefined;
}

const PHOTOS = { photos: { orderBy: { sortOrder: 'asc' } } } as const;
const flagsOf = (text: readonly string[], photos: readonly ReviewPhotoData[]) => [
  ...new Set([...text, ...photos.flatMap((photo) => photo.flags)]),
];

/** Gizleme gerekçesinin en kısa uzunluğu (yazara gider). */
export const HIDE_NOTE_MIN = 10;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const notFound = () => new AppException('common.errors.notFound', HttpStatus.NOT_FOUND);
const iso = (date: Date | null) => date?.toISOString() ?? null;

const tooLong = (field: string) =>
  new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, {
    fields: [{ field, code: 'too_big' }],
  });

type WithPhotos = Review & { readonly photos: readonly ReviewPhotoData[] };

/**
 * Puan ve yorumlar (Faz 8i, ADR-0061). Yalnızca alıcı satıcıyı puanlar; yorum siparişin
 * marketinde tutulur ve hemen yayınlanır. Metin ilan taramasıyla aynı kurallardan geçer:
 * iletişim bilgisi ve engelleyen kural reddedilir, şüpheli ifade yorumu moderatör onayına
 * bırakır. Satıcı bir kez yanıtlar; herkes şikâyet edebilir.
 */
@Injectable()
export class ReviewsService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly rules: ModerationRulesService,
    private readonly stats: ReviewStatsService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly photos: ReviewPhotosService,
  ) {}

  /** Sipariş sayfasındaki yorum kartı: hak, süre, yorum ve yapılabilecekler. */
  async forOrder(auth: AuthUser, publicId: string, now = new Date()) {
    const { order, role } = await this.locate(auth, publicId);
    const config = getMarketConfig(auth.market).reviews;
    const db = this.databases.db(auth.market);
    const [review, deadline] = await Promise.all([
      db.review.findUnique({ where: { orderId: order.id }, include: PHOTOS }),
      this.deadline(auth.market, order, config.windowDays),
    ]);
    const visible = review && (role === 'buyer' || review.status === 'PUBLISHED') ? review : null;
    const until = review && role === 'buyer' ? editableUntil(review, config.editHours, now) : null;
    return {
      enabled: config.enabled,
      role,
      deadline: iso(deadline),
      canWrite:
        config.enabled && role === 'buyer' && !review && deadline !== null && deadline > now,
      editableUntil: iso(until),
      canReply: role === 'seller' && review?.status === 'PUBLISHED' && review.reply === null,
      review: visible ? this.ownView(auth.market, visible) : null,
    };
  }

  /** Yorum yazabilen ya da düzenleyebilen alıcıya fotoğraf yükleme adresi. */
  async photoUpload(
    auth: AuthUser,
    publicId: string,
    contentType: string,
    size: number,
    now = new Date(),
  ) {
    const { order } = await this.locate(auth, publicId);
    const card = await this.forOrder(auth, publicId, now);
    if (!card.canWrite && card.editableUntil === null) {
      throw new AppException('review.errors.notEditable', HttpStatus.CONFLICT);
    }
    return this.photos.createUpload(auth.market, order.id, contentType, size);
  }

  async create(
    auth: AuthUser,
    locale: Locale,
    publicId: string,
    input: ReviewInput,
    now = new Date(),
  ) {
    const { order, role } = await this.locate(auth, publicId);
    if (role !== 'buyer') throw notFound();
    const config = this.enabledConfig(auth.market);
    const deadline = await this.deadline(auth.market, order, config.windowDays);
    if (!deadline) throw new AppException('review.errors.notEligible', HttpStatus.FORBIDDEN);
    if (deadline <= now) throw new AppException('review.errors.windowClosed', HttpStatus.CONFLICT);
    const text = await this.checkedComment(auth.market, locale, input.comment, config.commentMax);
    const db = this.databases.db(auth.market);
    const { photos, added } = await this.photos.prepare(
      auth.market,
      locale,
      order.id,
      input.photos ?? [],
    );
    const flags = flagsOf(text.flags, photos);
    let review: Review;
    try {
      review = await db.review.create({
        data: {
          orderId: order.id,
          sellerId: order.sellerId,
          buyerId: order.buyerId,
          rating: input.rating,
          comment: text.comment,
          locale,
          status: flags.length > 0 ? 'PENDING' : 'PUBLISHED',
          flags,
          ...(photos.length > 0 && {
            photos: { create: photos.map((photo, sortOrder) => ({ ...photo, sortOrder })) },
          }),
        },
      });
    } catch (error) {
      await this.photos.remove(added);
      if ((error as { code?: unknown } | null)?.code === 'P2002') {
        throw new AppException('review.errors.alreadyReviewed', HttpStatus.CONFLICT);
      }
      throw error;
    }
    if (review.status === 'PUBLISHED') await this.published(auth.market, order, review);
    return this.ownView(auth.market, { ...review, photos });
  }

  /** Yazar `editHours` içinde, satıcı yanıtlamadan önce düzenler; metin yeniden taranır. */
  async edit(
    auth: AuthUser,
    locale: Locale,
    publicId: string,
    input: ReviewInput,
    now = new Date(),
  ) {
    const { order, role } = await this.locate(auth, publicId);
    if (role !== 'buyer') throw notFound();
    const config = this.enabledConfig(auth.market);
    const db = this.databases.db(auth.market);
    const review = await db.review.findUnique({
      where: { orderId: order.id },
      include: PHOTOS,
    });
    if (!review) throw notFound();
    if (!editableUntil(review, config.editHours, now)) {
      throw new AppException('review.errors.notEditable', HttpStatus.CONFLICT);
    }
    const text = await this.checkedComment(auth.market, locale, input.comment, config.commentMax);
    // Alan gelmediyse fotoğraflar olduğu gibi kalır.
    const { photos, added, removed } = await this.photos.prepare(
      auth.market,
      locale,
      order.id,
      input.photos ?? review.photos.map((photo) => photo.id),
      review.photos,
    );
    const flags = flagsOf(text.flags, photos);
    // Satıcı arada yanıtladıysa veya moderatör gizlediyse düzenleme yarışı kaybeder.
    const saved = await db
      .$transaction(async (tx) => {
        const { count } = await tx.review.updateMany({
          where: { id: review.id, reply: null, status: { not: 'HIDDEN' } },
          data: {
            rating: input.rating,
            comment: text.comment,
            locale,
            // Moderatörün onayladığı yorum da yeni metinle yeniden taranır.
            status: flags.length > 0 ? 'PENDING' : 'PUBLISHED',
            flags,
            editedAt: now,
          },
        });
        if (count === 0) return false;
        if (input.photos !== undefined) await this.savePhotos(tx, review.id, photos);
        return true;
      })
      .catch(async (error: unknown) => {
        await this.photos.remove(added);
        throw error;
      });
    if (!saved) {
      await this.photos.remove(added);
      throw new AppException('review.errors.notEditable', HttpStatus.CONFLICT);
    }
    await this.photos.remove(removed);
    await this.stats.invalidate(auth.market, review.sellerId);
    const next = await db.review.findUniqueOrThrow({ where: { id: review.id } });
    return this.ownView(auth.market, { ...next, photos });
  }

  /** Satıcının tek yanıtı (yayındaki yoruma). Şüpheli ifade de reddedilir: yanıtın onay kuyruğu yok. */
  async reply(auth: AuthUser, publicId: string, raw: string, now = new Date()) {
    const { market, review } = await this.find(publicId);
    if (market !== auth.market || review.sellerId !== auth.userId) throw notFound();
    const config = this.enabledConfig(market);
    if (review.status !== 'PUBLISHED') {
      throw new AppException('review.errors.notReplyable', HttpStatus.CONFLICT);
    }
    if (review.reply !== null) {
      throw new AppException('review.errors.alreadyReplied', HttpStatus.CONFLICT);
    }
    const text = normalizeText(raw);
    if (text.length === 0) {
      throw new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, {
        fields: [{ field: 'text', code: 'too_small' }],
      });
    }
    if (text.length > config.replyMax) throw tooLong('text');
    const locale = review.locale;
    const scan = scanFields([{ field: 'text', text }], locale, await this.rules.ruleSet(market));
    this.assertClean(scan);
    if (scan.terms.length > 0) {
      throw new AppException('review.errors.prohibited', HttpStatus.BAD_REQUEST, {
        fields: [{ field: 'text', code: 'prohibited' }],
      });
    }
    const db = this.databases.db(market);
    const { count } = await db.review.updateMany({
      where: { id: review.id, reply: null, status: 'PUBLISHED' },
      data: { reply: text, repliedAt: now },
    });
    if (count === 0) throw new AppException('review.errors.alreadyReplied', HttpStatus.CONFLICT);
    const order = await db.order.findUniqueOrThrow({ where: { id: review.orderId } });
    await this.notifications.notifySafely(
      { market, userId: review.buyerId },
      { type: 'reviewReply', data: orderNotificationData(market, order, 'buyer') },
    );
    return this.ownView(
      market,
      await db.review.findUniqueOrThrow({ where: { id: review.id }, include: PHOTOS }),
    );
  }

  /** Şikâyet: oturum açmış herkes (başka marketten de); kişi başına yorumda bir kez. */
  async report(auth: AuthUser, publicId: string, input: ReviewReportInput): Promise<void> {
    const { market, review } = await this.find(publicId);
    if (review.status !== 'PUBLISHED') throw notFound();
    if (market === auth.market && review.buyerId === auth.userId) {
      throw new AppException('review.errors.ownReview', HttpStatus.BAD_REQUEST);
    }
    const note = normalizeLine(input.note ?? '');
    if (note.length > REVIEW_REPORT_NOTE_MAX) throw tooLong('note');
    if (input.reason === 'OTHER' && note.length === 0) {
      throw new AppException('review.errors.reportNoteRequired', HttpStatus.BAD_REQUEST, {
        fields: [{ field: 'note', code: 'too_small' }],
      });
    }
    try {
      await this.databases.db(market).reviewReport.create({
        data: {
          reviewId: review.id,
          reporterId: auth.userId,
          reporterMarket: auth.market,
          reason: input.reason,
          note: note || null,
        },
      });
    } catch (error) {
      if ((error as { code?: unknown } | null)?.code === 'P2002') {
        throw new AppException('review.errors.alreadyReported', HttpStatus.CONFLICT);
      }
      throw error;
    }
  }

  /**
   * Satıcının herkese açık yorumları (yeniden eskiye) ve istatistikleri. İlk sayfada alıcıların
   * son fotoğrafları da gelir; `listing` verilince liste, şerit ve `product` o ilanındır.
   */
  async listForSeller(
    publicSellerId: string,
    cursor: string | undefined,
    { rating, photos, listing }: ReviewListFilter = {},
  ) {
    const decoded = decodeId(publicSellerId);
    if (!decoded || !UUID.test(decoded.uuid)) throw notFound();
    const { market, uuid: sellerId } = decoded;
    const db = this.databases.db(market);
    const seller = await db.user.findUnique({ where: { id: sellerId }, select: { status: true } });
    if (!seller || (seller.status !== 'ACTIVE' && seller.status !== 'RESTRICTED')) {
      throw notFound();
    }
    const after = cursor ? decodeId(cursor) : undefined;
    if (listing !== undefined && !UUID.test(listing)) throw notFound();
    const scope: Prisma.ReviewWhereInput = {
      sellerId,
      status: 'PUBLISHED',
      ...(listing ? { order: { listingId: listing } } : {}),
    };
    const rows = await db.review.findMany({
      where: {
        ...scope,
        ...(rating ? { rating } : {}),
        ...(photos ? { photos: { some: {} } } : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: REVIEWS_PAGE + 1,
      ...(after?.market === market && UUID.test(after.uuid)
        ? { cursor: { id: after.uuid }, skip: 1 }
        : {}),
      include: { order: { select: { listingTitle: true } }, ...PHOTOS },
    });
    const page = rows.slice(0, REVIEWS_PAGE);
    const [names, gallery, photoCount, product] = await Promise.all([
      this.displayNames(
        market,
        page.map((r) => r.buyerId),
      ),
      cursor
        ? []
        : db.reviewPhoto.findMany({
            where: { review: scope },
            orderBy: [
              { review: { createdAt: 'desc' } },
              { reviewId: 'desc' },
              { sortOrder: 'asc' },
            ],
            take: REVIEW_GALLERY,
          }),
      db.review.count({ where: { ...scope, photos: { some: {} } } }),
      listing
        ? db.review.aggregate({ where: scope, _avg: { rating: true }, _count: { _all: true } })
        : null,
    ]);
    return {
      stats: await this.stats.forSeller(market, sellerId),
      items: page.map((r) => ({
        id: encodeId(market, r.id),
        rating: r.rating,
        comment: r.comment,
        locale: r.locale,
        listingTitle: r.order.listingTitle,
        author: maskName(names.get(r.buyerId) ?? ''),
        createdAt: r.createdAt.toISOString(),
        edited: r.editedAt !== null,
        reply: r.reply,
        repliedAt: iso(r.repliedAt),
        photos: r.photos.map((photo) => this.photos.view(photo)),
      })),
      /** Alıcıların son fotoğrafları; sonraki sayfalarda boş. */
      gallery: gallery.map((photo) => this.photos.view(photo)),
      photoCount,
      product: product && {
        average: product._avg.rating === null ? null : Math.round(product._avg.rating * 10) / 10,
        count: product._count._all,
      },
      nextCursor: rows.length > REVIEWS_PAGE ? encodeId(market, page.at(-1)!.id) : null,
    };
  }

  // --- Moderatör kuyruğu ---------------------------------------------------------------------

  /** Onay bekleyen veya açık şikâyeti olan yorumlar, en eskisi önce. */
  async queue(market: Market, page = 0) {
    const db = this.databases.db(market);
    const rows = await db.review.findMany({
      where: {
        OR: [{ status: 'PENDING' }, { reports: { some: { status: 'OPEN' } } }],
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      skip: page * REVIEWS_PAGE,
      take: REVIEWS_PAGE + 1,
      include: {
        ...PHOTOS,
        order: { select: { listingTitle: true } },
        reports: {
          where: { status: 'OPEN' },
          select: { reason: true, note: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    const slice = rows.slice(0, REVIEWS_PAGE);
    const names = await this.displayNames(market, [
      ...slice.map((r) => r.sellerId),
      ...slice.map((r) => r.buyerId),
    ]);
    return {
      items: slice.map((r) => ({
        id: encodeId(market, r.id),
        rating: r.rating,
        comment: r.comment,
        locale: r.locale,
        status: r.status,
        flags: r.flags,
        reply: r.reply,
        photos: r.photos.map((photo) => this.photos.view(photo)),
        listingTitle: r.order.listingTitle,
        seller: { id: encodeId(market, r.sellerId), name: names.get(r.sellerId) ?? null },
        buyer: { id: encodeId(market, r.buyerId), name: names.get(r.buyerId) ?? null },
        reports: r.reports.map((p) => ({
          reason: p.reason,
          note: p.note,
          createdAt: p.createdAt.toISOString(),
        })),
        createdAt: r.createdAt.toISOString(),
      })),
      nextPage: rows.length > REVIEWS_PAGE ? page + 1 : null,
    };
  }

  /**
   * Moderatör kararı. PUBLISH: yorum yayında kalır veya yayına alınır, şikâyetler reddedilir.
   * HIDE: yorum gizlenir (ortalamadan çıkar), şikâyetler işleme alınır. REMOVE_REPLY ve
   * REMOVE_PHOTOS: yalnızca satıcının yanıtı ya da fotoğraflar (dosyalarıyla) silinir. Her karar denetim kaydına yazılır. Gizlemede not zorunludur: yazara
   * gerekçe olarak gider (DSA md. 17, ADR-0065).
   */
  async decide(
    market: Market,
    publicId: string,
    decision: ReviewDecision,
    note: string | undefined,
    actor: AuthUser,
    meta: RequestMeta,
    now = new Date(),
  ) {
    const found = await this.find(publicId);
    if (found.market !== market) throw notFound();
    const review = found.review;
    const db = this.databases.db(market);
    const openReports = await db.reviewReport.count({
      where: { reviewId: review.id, status: 'OPEN' },
    });
    if (decision === 'REMOVE_REPLY' && review.reply === null) {
      throw new AppException('review.errors.noReply', HttpStatus.CONFLICT);
    }
    const dropped =
      decision === 'REMOVE_PHOTOS'
        ? await db.reviewPhoto.findMany({ where: { reviewId: review.id } })
        : [];
    if (decision === 'REMOVE_PHOTOS' && dropped.length === 0) {
      throw new AppException('review.errors.noPhotos', HttpStatus.CONFLICT);
    }
    if (decision === 'PUBLISH' && review.status === 'PUBLISHED' && openReports === 0) {
      throw new AppException('review.errors.nothingToReview', HttpStatus.CONFLICT);
    }
    const moderationNote = note ? normalizeLine(note).slice(0, 500) || null : null;
    if (decision === 'HIDE' && (moderationNote?.length ?? 0) < HIDE_NOTE_MIN) {
      throw new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, {
        fields: [{ field: 'note', code: 'too_small' }],
      });
    }
    const moderation = {
      moderatedAt: now,
      moderatedById: actor.userId,
      moderatedByMarket: actor.market,
      moderationNote,
    };
    const updated = await db.$transaction(async (tx) => {
      const next = await tx.review.update({
        where: { id: review.id },
        data:
          decision === 'REMOVE_REPLY'
            ? { ...moderation, reply: null, repliedAt: null }
            : decision === 'REMOVE_PHOTOS'
              ? moderation
              : { ...moderation, status: decision === 'HIDE' ? 'HIDDEN' : 'PUBLISHED' },
      });
      if (decision === 'REMOVE_PHOTOS') {
        await tx.reviewPhoto.deleteMany({ where: { id: { in: dropped.map((p) => p.id) } } });
      }
      // Onaylanan fotoğraf, yorumun metni düzenlenince yeniden kuyruğa düşmez.
      if (decision === 'PUBLISH') {
        await tx.reviewPhoto.updateMany({ where: { reviewId: review.id }, data: { flags: [] } });
      }
      await tx.reviewReport.updateMany({
        where: { reviewId: review.id, status: 'OPEN' },
        data: {
          status: decision === 'PUBLISH' ? 'DISMISSED' : 'ACTIONED',
          handledById: actor.userId,
          handledAt: now,
        },
      });
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.reviewModerated,
        actorId: actor.userId,
        targetId: review.id,
        meta,
        metadata: {
          decision,
          from: review.status,
          reports: openReports,
          ...(actor.market !== market ? { actorMarket: actor.market } : {}),
        },
      });
      return next;
    });
    await this.photos.remove(dropped);
    await this.stats.invalidate(market, review.sellerId);
    // Onay bekleyen yorum ilk kez yayına girdi: satıcı şimdi haberdar olur.
    if (review.status === 'PENDING' && updated.status === 'PUBLISHED') {
      const order = await db.order.findUniqueOrThrow({ where: { id: review.orderId } });
      await this.notifyReceived(market, order, updated);
    }
    // Gerekçe bildirimi (DSA md. 17): yazar neden gizlendiğini ve itiraz yolunu öğrenir.
    if (review.status !== 'HIDDEN' && updated.status === 'HIDDEN' && moderationNote) {
      const order = await db.order.findUniqueOrThrow({ where: { id: review.orderId } });
      await this.notifications.notifySafely(
        { market, userId: review.buyerId },
        {
          type: 'reviewHidden',
          data: { ...orderNotificationData(market, order, 'buyer'), note: moderationNote },
          now,
        },
      );
    }
    return { status: updated.status, reply: updated.reply };
  }

  // --- Yardımcılar ---------------------------------------------------------------------------

  /** Kullanıcıya gösterilen kendi yorumu (alıcı her durumda, satıcı yalnızca yayındakini görür). */
  private ownView(market: Market, review: WithPhotos) {
    return {
      id: encodeId(market, review.id),
      rating: review.rating,
      comment: review.comment,
      locale: review.locale,
      status: review.status,
      createdAt: review.createdAt.toISOString(),
      editedAt: iso(review.editedAt),
      reply: review.reply,
      repliedAt: iso(review.repliedAt),
      photos: review.photos.map((photo) => this.photos.view(photo)),
    };
  }

  /** Düzenlenen yorumun fotoğraflarını verilen sıraya getirir. */
  private async savePhotos(
    tx: Prisma.TransactionClient,
    reviewId: string,
    photos: readonly ReviewPhotoData[],
  ): Promise<void> {
    await tx.reviewPhoto.deleteMany({ where: { reviewId } });
    if (photos.length === 0) return;
    await tx.reviewPhoto.createMany({
      data: photos.map(({ id, publicKey, width, height, flags }, sortOrder) => ({
        id,
        reviewId,
        sortOrder,
        publicKey,
        width,
        height,
        flags,
      })),
    });
  }

  private enabledConfig(market: Market) {
    const config = getMarketConfig(market).reviews;
    if (!config.enabled) throw new AppException('review.errors.disabled', HttpStatus.FORBIDDEN);
    return config;
  }

  /** Siparişi tarafın gözünden bulur. Satıcı ödenmemiş siparişi görmez (yorum zaten olamaz). */
  private async locate(
    auth: AuthUser,
    publicId: string,
  ): Promise<{ order: Order; role: 'buyer' | 'seller' }> {
    const decoded = decodeId(publicId);
    if (!decoded || decoded.market !== auth.market || !UUID.test(decoded.uuid)) throw notFound();
    const order = await this.databases
      .db(auth.market)
      .order.findUnique({ where: { id: decoded.uuid } });
    if (!order) throw notFound();
    if (order.buyerId === auth.userId) return { order, role: 'buyer' };
    if (order.sellerId === auth.userId && order.paidAt !== null) return { order, role: 'seller' };
    throw notFound();
  }

  private async deadline(market: Market, order: Order, windowDays: number): Promise<Date | null> {
    if (order.status !== 'COMPLETED' && order.status !== 'REFUNDED') return null;
    const events = await this.databases.db(market).orderEvent.findMany({
      where: { orderId: order.id },
      select: { event: true },
    });
    return reviewDeadline(
      order,
      events.map((e) => e.event),
      windowDays,
    );
  }

  private async find(publicId: string): Promise<{ market: Market; review: Review }> {
    const decoded = decodeId(publicId);
    if (!decoded || !UUID.test(decoded.uuid)) throw notFound();
    const review = await this.databases
      .db(decoded.market)
      .review.findUnique({ where: { id: decoded.uuid } });
    if (!review) throw notFound();
    return { market: decoded.market, review };
  }

  /** Yorum metni: normalleştirme, uzunluk, tarama. Şüpheli kural nedenleri döner. */
  private async checkedComment(
    market: Market,
    locale: Locale,
    raw: string | undefined,
    max: number,
  ): Promise<{ comment: string | null; flags: string[] }> {
    const comment = normalizeText(raw ?? '');
    if (comment.length === 0) return { comment: null, flags: [] };
    if (comment.length > max) throw tooLong('comment');
    const scan = scanFields(
      [{ field: 'comment', text: comment }],
      locale,
      await this.rules.ruleSet(market),
    );
    this.assertClean(scan);
    return { comment, flags: [...new Set(scan.terms.map((t) => t.reason))] };
  }

  /** İletişim bilgisi ve engelleyen kural 400 (eşleşen ifade söylenmez). */
  private assertClean(scan: ReturnType<typeof scanFields>): void {
    const block = blocking(scan);
    if (block?.type === 'contact') {
      throw new AppException('review.errors.contactInfo', HttpStatus.BAD_REQUEST, {
        values: { kind: block.kind },
        fields: [{ field: block.field, code: 'contact_info' }],
      });
    }
    if (block?.type === 'prohibited') {
      throw new AppException('review.errors.prohibited', HttpStatus.BAD_REQUEST, {
        fields: [{ field: block.field, code: 'prohibited' }],
      });
    }
  }

  private async published(market: Market, order: Order, review: Review): Promise<void> {
    await this.stats.invalidate(market, review.sellerId);
    await this.notifyReceived(market, order, review);
  }

  private notifyReceived(market: Market, order: Order, review: Review) {
    return this.notifications.notifySafely(
      { market, userId: review.sellerId },
      {
        type: 'reviewReceived',
        data: { ...orderNotificationData(market, order, 'seller'), rating: review.rating },
      },
    );
  }

  private async displayNames(market: Market, userIds: readonly string[]) {
    if (userIds.length === 0) return new Map<string, string>();
    const profiles = await this.databases.db(market).profile.findMany({
      where: { userId: { in: [...new Set(userIds)] } },
      select: { userId: true, displayName: true },
    });
    return new Map(profiles.map((p) => [p.userId, p.displayName]));
  }
}
