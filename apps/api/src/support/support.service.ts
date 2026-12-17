import { getMarketConfig, type SupportConfig } from '@argus/config';
import { decodeId, encodeId, type Locale, type Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { Prisma, SupportTicket } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { normalizeLine, normalizeText } from '../listings/listing-rules.js';
import { SupportFilesService, type StoredFile } from './support-files.service.js';
import { respondBy, SUPPORT_MESSAGES_MAX, SUPPORT_PAGE, ticketReference } from './support-rules.js';
import type {
  CreateTicketInput,
  SupportUploadInput,
  TicketMessageInput,
  TicketRatingInput,
} from './support.schemas.js';
import { autoCloseAt, messageView, ticketSummary, type MessageWithFiles } from './support-view.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Konunun en kısa hâli (anlamlı bir başlık). */
const SUBJECT_MIN = 3;
const RATING_COMMENT_MAX = 500;

export const notFound = () => new AppException('common.errors.notFound', HttpStatus.NOT_FOUND);
export const invalid = (field: string, code = 'invalid') =>
  new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, {
    fields: [{ field, code }],
  });
export const closedError = () => new AppException('support.errors.closed', HttpStatus.CONFLICT);

/** Talep içi bildirim verisi: herkese açık kimlik ve gösterilen numara. */
export const ticketNotificationData = (market: Market, ticket: SupportTicket) => ({
  ticketId: encodeId(market, ticket.id),
  number: ticketReference(ticket.number),
});

/** İleti metni: boş olamaz, market sınırını aşamaz. */
export function messageBody(raw: string, config: SupportConfig, field = 'body'): string {
  const body = normalizeText(raw);
  if (body.length === 0) throw invalid(field, 'too_small');
  if (body.length > config.messageMax) throw invalid(field, 'too_big');
  return body;
}

export function enabledConfig(market: Market): SupportConfig {
  const config = getMarketConfig(market).support;
  if (!config.enabled) {
    throw new AppException('support.errors.disabled', HttpStatus.SERVICE_UNAVAILABLE);
  }
  return config;
}

/** Ekleri sırayla getirir (gösterim sırası yüklemeyle aynı). */
export const withFiles = {
  attachments: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
} satisfies Prisma.SupportMessageInclude;

/**
 * Destek talepleri, kullanıcı tarafı (Faz 8j, ADR-0062). Talep kullanıcının marketinde tutulur;
 * yalnızca sahibi görür. Askıdaki ve kısıtlı hesap da talep açar (itiraz ve hesap sorunları).
 * Görevli iç notları kullanıcıya hiç dönmez.
 */
@Injectable()
export class SupportService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly files: SupportFilesService,
  ) {}

  createUpload(auth: AuthUser, input: SupportUploadInput) {
    enabledConfig(auth.market);
    return this.files.createUpload(auth.market, auth.userId, input);
  }

  /** Kullanıcının talepleri: `open` kapanmamışlar, `closed` kapananlar; yeniden eskiye. */
  async list(auth: AuthUser, view: 'open' | 'closed', page = 0) {
    const rows = await this.databases.db(auth.market).supportTicket.findMany({
      where: {
        userId: auth.userId,
        status: view === 'open' ? { not: 'CLOSED' } : 'CLOSED',
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      skip: page * SUPPORT_PAGE,
      take: SUPPORT_PAGE + 1,
    });
    return {
      items: rows.slice(0, SUPPORT_PAGE).map((t) => ticketSummary(auth.market, t)),
      nextPage: rows.length > SUPPORT_PAGE ? page + 1 : null,
    };
  }

  async create(auth: AuthUser, locale: Locale, input: CreateTicketInput, now = new Date()) {
    const market = auth.market;
    const config = enabledConfig(market);
    if (!config.categories.includes(input.category)) throw invalid('category');
    const subject = normalizeLine(input.subject);
    if (subject.length < SUBJECT_MIN) throw invalid('subject', 'too_small');
    if (subject.length > config.subjectMax) throw invalid('subject', 'too_big');
    const body = messageBody(input.body, config);
    const orderId = input.orderId ? await this.ownOrder(auth, input.orderId) : null;
    const listingId = input.listingId ? await this.ownListing(auth, input.listingId) : null;
    const db = this.databases.db(market);
    const open = await db.supportTicket.count({
      where: { userId: auth.userId, status: { not: 'CLOSED' } },
    });
    if (open >= config.maxOpenPerUser) {
      throw new AppException('support.errors.tooManyOpen', HttpStatus.CONFLICT, {
        values: { max: config.maxOpenPerUser },
      });
    }
    const keys = this.files.keys(market, auth.userId, input.uploadKeys);
    const stored = await this.files.store(market, auth.userId, keys);
    const ticket = await this.files.guarded(stored, () =>
      db.supportTicket.create({
        data: {
          userId: auth.userId,
          category: input.category,
          subject,
          locale,
          orderId,
          listingId,
          respondBy: respondBy(null, config, now),
          lastUserAt: now,
          messages: {
            create: {
              author: 'USER',
              authorId: auth.userId,
              authorMarket: market,
              body,
              createdAt: now,
              attachments: { create: fileRows(stored) },
            },
          },
        },
      }),
    );
    return this.detail(auth, encodeId(market, ticket.id), now);
  }

  /** Talep ve iletileri (iç notlar hariç); yapılabilecekler. */
  async detail(auth: AuthUser, publicId: string, now = new Date()) {
    const ticket = await this.own(auth, publicId);
    const db = this.databases.db(auth.market);
    const config = getMarketConfig(auth.market).support;
    const [messages, order, listing] = await Promise.all([
      db.supportMessage.findMany({
        where: { ticketId: ticket.id, internal: false },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        include: withFiles,
      }),
      ticket.orderId
        ? db.order.findUnique({
            where: { id: ticket.orderId },
            select: { id: true, listingTitle: true },
          })
        : null,
      ticket.listingId
        ? db.listing.findUnique({
            where: { id: ticket.listingId },
            select: { id: true, title: true },
          })
        : null,
    ]);
    const closed = ticket.status === 'CLOSED';
    return {
      ...ticketSummary(auth.market, ticket),
      order: order ? { id: encodeId(auth.market, order.id), title: order.listingTitle } : null,
      listing: listing ? { id: encodeId(auth.market, listing.id), title: listing.title } : null,
      autoCloseAt: autoCloseAt(ticket, config),
      closedBy: ticket.closedBy,
      rating: ticket.rating,
      ratingComment: ticket.ratingComment,
      canReply: !closed && messages.length < SUPPORT_MESSAGES_MAX,
      canClose: !closed,
      canRate: closed && ticket.rating === null,
      messages: await Promise.all(messages.map((m) => this.view(auth.market, m))),
      serverTime: now.toISOString(),
    };
  }

  /** Kullanıcı yazar: talep yeniden görevli yanıtı bekler (SLA ilk yanıtsız iletiden). */
  async reply(auth: AuthUser, publicId: string, input: TicketMessageInput, now = new Date()) {
    const market = auth.market;
    const config = enabledConfig(market);
    const ticket = await this.own(auth, publicId);
    if (ticket.status === 'CLOSED') throw closedError();
    const body = messageBody(input.body, config);
    const db = this.databases.db(market);
    if (
      (await db.supportMessage.count({ where: { ticketId: ticket.id } })) >= SUPPORT_MESSAGES_MAX
    ) {
      throw new AppException('support.errors.tooManyMessages', HttpStatus.CONFLICT);
    }
    const keys = this.files.keys(market, auth.userId, input.uploadKeys);
    const stored = await this.files.store(market, auth.userId, keys);
    await this.files.guarded(stored, () =>
      db.$transaction(async (tx) => {
        // Görevli arada kapattıysa ileti eklenmez (koşullu güncelleme).
        const { count } = await tx.supportTicket.updateMany({
          where: { id: ticket.id, status: { not: 'CLOSED' } },
          data: {
            status: 'OPEN',
            respondBy: respondBy(ticket.respondBy, config, now),
            lastUserAt: now,
          },
        });
        if (count === 0) throw closedError();
        await tx.supportMessage.create({
          data: {
            ticketId: ticket.id,
            author: 'USER',
            authorId: auth.userId,
            authorMarket: market,
            body,
            createdAt: now,
            attachments: { create: fileRows(stored) },
          },
        });
      }),
    );
    return this.detail(auth, publicId, now);
  }

  /** Kullanıcı sorununun çözüldüğünü söyler ve talebi kapatır. */
  async close(auth: AuthUser, publicId: string, now = new Date()) {
    const ticket = await this.own(auth, publicId);
    const db = this.databases.db(auth.market);
    const closed = await db.$transaction(async (tx) => {
      const { count } = await tx.supportTicket.updateMany({
        where: { id: ticket.id, status: { not: 'CLOSED' } },
        data: { status: 'CLOSED', closedAt: now, closedBy: 'USER', respondBy: null },
      });
      if (count === 0) return false;
      await tx.supportMessage.create({
        data: { ticketId: ticket.id, author: 'SYSTEM', body: 'closedByUser', createdAt: now },
      });
      return true;
    });
    if (!closed) throw closedError();
    return this.detail(auth, publicId, now);
  }

  /** Kapanmış talebe bir kez memnuniyet puanı (1–5) ve isteğe bağlı not. */
  async rate(auth: AuthUser, publicId: string, input: TicketRatingInput, now = new Date()) {
    const ticket = await this.own(auth, publicId);
    const comment = normalizeText(input.comment ?? '');
    if (comment.length > RATING_COMMENT_MAX) throw invalid('comment', 'too_big');
    const { count } = await this.databases.db(auth.market).supportTicket.updateMany({
      where: { id: ticket.id, status: 'CLOSED', rating: null },
      data: { rating: input.rating, ratingComment: comment || null, ratedAt: now },
    });
    if (count === 0) {
      throw new AppException('support.errors.notRateable', HttpStatus.CONFLICT);
    }
    return this.detail(auth, publicId, now);
  }

  private async view(market: Market, message: MessageWithFiles) {
    const urls = await Promise.all(message.attachments.map((a, i) => this.files.download(a, i)));
    // Kullanıcı görevlinin kimliğini görmez: "Argus Destek" olarak gösterilir.
    return messageView(market, message, urls);
  }

  private async own(auth: AuthUser, publicId: string): Promise<SupportTicket> {
    const decoded = decodeId(publicId);
    if (!decoded || decoded.market !== auth.market || !UUID.test(decoded.uuid)) throw notFound();
    const ticket = await this.databases
      .db(auth.market)
      .supportTicket.findUnique({ where: { id: decoded.uuid } });
    if (!ticket || ticket.userId !== auth.userId) throw notFound();
    return ticket;
  }

  /** Bağlanan sipariş kullanıcının (alıcı veya satıcı) olmalı. */
  private async ownOrder(auth: AuthUser, publicId: string): Promise<string> {
    const decoded = decodeId(publicId);
    if (!decoded || decoded.market !== auth.market || !UUID.test(decoded.uuid)) {
      throw invalid('orderId');
    }
    const order = await this.databases.db(auth.market).order.findUnique({
      where: { id: decoded.uuid },
      select: { buyerId: true, sellerId: true },
    });
    if (!order || (order.buyerId !== auth.userId && order.sellerId !== auth.userId)) {
      throw invalid('orderId');
    }
    return decoded.uuid;
  }

  /** Bağlanan ilan kullanıcının kendi ilanı olmalı (başkasının ilanı için şikâyet akışı var). */
  private async ownListing(auth: AuthUser, publicId: string): Promise<string> {
    const decoded = decodeId(publicId);
    if (!decoded || decoded.market !== auth.market || !UUID.test(decoded.uuid)) {
      throw invalid('listingId');
    }
    const listing = await this.databases.db(auth.market).listing.findUnique({
      where: { id: decoded.uuid },
      select: { sellerId: true },
    });
    if (!listing || listing.sellerId !== auth.userId) throw invalid('listingId');
    return decoded.uuid;
  }
}

export const fileRows = (files: readonly StoredFile[]) =>
  files.map((f) => ({ key: f.key, contentType: f.contentType, size: f.size }));
