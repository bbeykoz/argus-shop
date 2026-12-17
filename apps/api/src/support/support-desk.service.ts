import { getMarketConfig } from '@argus/config';
import { decodeId, encodeId, type Market } from '@argus/types';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import type { Prisma, SupportTicket } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { SupportFilesService } from './support-files.service.js';
import { autoCloseBefore, SUPPORT_MESSAGES_MAX, SUPPORT_PAGE } from './support-rules.js';
import type { DeskMessageInput, DeskUpdateInput } from './support.schemas.js';
import { autoCloseAt, messageView, ticketSummary, type MessageWithFiles } from './support-view.js';
import {
  closedError,
  messageBody,
  notFound,
  ticketNotificationData,
  withFiles,
} from './support.service.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Otomatik kapanmada bir turda işlenen en çok talep (sonraki tur devam eder). */
const AUTO_CLOSE_BATCH = 500;

export const DESK_VIEWS = ['unassigned', 'mine', 'open', 'closed'] as const;
export type DeskView = (typeof DESK_VIEWS)[number];

type Tx = Prisma.TransactionClient;
type StaffRef = { readonly market: Market; readonly id: string };

const mine = (ticket: SupportTicket, auth: AuthUser) =>
  ticket.assigneeId === auth.userId && ticket.assigneeMarket === auth.market;

/**
 * Destek masası, görevli tarafı (Faz 8j, ADR-0062): SUPPORT rolü, yalnızca yetkili olunan
 * market. Kullanıcıya yanıt talebi üstlenen görevlinindir (sahipsiz talep yanıtlanınca
 * üstlenilir); iç not her görevliye açıktır. Üstlenme, bırakma, öncelik/konu değişikliği ve
 * kapatma denetim kaydına yazılır.
 */
@Injectable()
export class SupportDeskService {
  private readonly logger = new Logger(SupportDeskService.name);

  constructor(
    private readonly databases: DatabaseRouter,
    private readonly files: SupportFilesService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Kuyruk. `unassigned`: sahipsiz ve yanıt bekleyen; `mine`: görevlinin süren talepleri;
   * `open`: kapanmamış tümü (yanıt süresi en yakın önce); `closed`: kapananlar (yeniden eskiye).
   */
  async queue(
    market: Market,
    auth: AuthUser,
    view: DeskView,
    category: string | undefined,
    page = 0,
    now = new Date(),
  ) {
    const db = this.databases.db(market);
    const where: Prisma.SupportTicketWhereInput = {
      ...(view === 'unassigned' ? { status: 'OPEN', assigneeId: null } : {}),
      ...(view === 'mine'
        ? { status: { not: 'CLOSED' }, assigneeMarket: auth.market, assigneeId: auth.userId }
        : {}),
      ...(view === 'open' ? { status: { not: 'CLOSED' } } : {}),
      ...(view === 'closed' ? { status: 'CLOSED' } : {}),
      ...(category ? { category: category as SupportTicket['category'] } : {}),
    };
    const orderBy: Prisma.SupportTicketOrderByWithRelationInput[] =
      view === 'closed'
        ? [{ closedAt: 'desc' }, { id: 'desc' }]
        : [{ respondBy: { sort: 'asc', nulls: 'last' } }, { priority: 'desc' }, { id: 'asc' }];
    const [rows, unassigned, overdue, minePending] = await Promise.all([
      db.supportTicket.findMany({
        where,
        orderBy,
        skip: page * SUPPORT_PAGE,
        take: SUPPORT_PAGE + 1,
      }),
      db.supportTicket.count({ where: { status: 'OPEN', assigneeId: null } }),
      db.supportTicket.count({ where: { status: 'OPEN', respondBy: { lt: now } } }),
      db.supportTicket.count({
        where: { status: 'OPEN', assigneeMarket: auth.market, assigneeId: auth.userId },
      }),
    ]);
    const slice = rows.slice(0, SUPPORT_PAGE);
    const names = await this.names(market, slice);
    return {
      counts: { unassigned, overdue, mine: minePending },
      items: slice.map((t) => ({
        ...ticketSummary(market, t),
        priority: t.priority,
        respondBy: t.respondBy?.toISOString() ?? null,
        overdue: t.status === 'OPEN' && t.respondBy !== null && t.respondBy < now,
        user: { id: encodeId(market, t.userId), name: names.get(`${market}:${t.userId}`) ?? null },
        assignee: this.assignee(t, auth, names),
        rating: t.rating,
      })),
      nextPage: rows.length > SUPPORT_PAGE ? page + 1 : null,
    };
  }

  /** Talep, iletiler (iç notlar dahil) ve yapılabilecekler. */
  async detail(market: Market, publicId: string, auth: AuthUser, now = new Date()) {
    const ticket = await this.locate(market, publicId);
    const db = this.databases.db(market);
    const [messages, user, order, listing, admin] = await Promise.all([
      db.supportMessage.findMany({
        where: { ticketId: ticket.id },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        include: withFiles,
      }),
      db.user.findUnique({
        where: { id: ticket.userId },
        select: { status: true, createdAt: true, locale: true },
      }),
      ticket.orderId
        ? db.order.findUnique({
            where: { id: ticket.orderId },
            select: { id: true, listingTitle: true, status: true },
          })
        : null,
      ticket.listingId
        ? db.listing.findUnique({
            where: { id: ticket.listingId },
            select: { id: true, title: true, status: true },
          })
        : null,
      this.isAdmin(auth),
    ]);
    const names = await this.names(market, [ticket], messages);
    const closed = ticket.status === 'CLOSED';
    const own = mine(ticket, auth);
    const actions = closed
      ? []
      : [
          ...(ticket.assigneeId ? [] : ['claim']),
          ...(ticket.assigneeId && (own || admin) ? ['release'] : []),
          ...(!ticket.assigneeId || own || admin ? ['reply', 'close'] : []),
          'note',
          'update',
        ];
    return {
      ...ticketSummary(market, ticket),
      priority: ticket.priority,
      respondBy: ticket.respondBy?.toISOString() ?? null,
      overdue: ticket.status === 'OPEN' && ticket.respondBy !== null && ticket.respondBy < now,
      firstRespondedAt: ticket.firstRespondedAt?.toISOString() ?? null,
      autoCloseAt: autoCloseAt(ticket, getMarketConfig(market).support),
      closedBy: ticket.closedBy,
      rating: ticket.rating,
      ratingComment: ticket.ratingComment,
      user: {
        id: encodeId(market, ticket.userId),
        name: names.get(`${market}:${ticket.userId}`) ?? null,
        status: user?.status ?? null,
        locale: user?.locale ?? null,
        memberSince: user?.createdAt.toISOString() ?? null,
      },
      order: order
        ? { id: encodeId(market, order.id), title: order.listingTitle, status: order.status }
        : null,
      listing: listing
        ? { id: encodeId(market, listing.id), title: listing.title, status: listing.status }
        : null,
      assignee: this.assignee(ticket, auth, names),
      actions,
      messages: await Promise.all(
        messages.map(async (m) => {
          const urls = await Promise.all(m.attachments.map((a, i) => this.files.download(a, i)));
          const staff =
            m.author === 'STAFF' && m.authorId && m.authorMarket
              ? {
                  name: names.get(`${m.authorMarket}:${m.authorId}`) ?? null,
                  mine: m.authorId === auth.userId && m.authorMarket === auth.market,
                }
              : undefined;
          return messageView(market, m, urls, staff);
        }),
      ),
    };
  }

  /** Talebi üstlenir (aynı anda tek görevli: koşullu güncelleme). */
  async claim(
    market: Market,
    publicId: string,
    auth: AuthUser,
    meta: RequestMeta,
    now = new Date(),
  ) {
    const ticket = await this.locate(market, publicId);
    if (ticket.status === 'CLOSED') throw closedError();
    const claimed = await this.databases.db(market).$transaction(async (tx) => {
      const { count } = await tx.supportTicket.updateMany({
        where: { id: ticket.id, assigneeId: null, status: { not: 'CLOSED' } },
        data: { assigneeId: auth.userId, assigneeMarket: auth.market, assignedAt: now },
      });
      if (count === 0) return false;
      await this.record(tx, market, auth, ticket, AUDIT_ACTIONS.supportTicketClaimed, meta);
      return true;
    });
    if (!claimed) throw new AppException('support.errors.alreadyClaimed', HttpStatus.CONFLICT);
    return this.detail(market, publicId, auth, now);
  }

  /** Talebi bırakır: üstlenen görevli veya yönetici (ADMIN). */
  async release(market: Market, publicId: string, auth: AuthUser, meta: RequestMeta) {
    const ticket = await this.locate(market, publicId);
    if (!ticket.assigneeId || (!mine(ticket, auth) && !(await this.isAdmin(auth)))) {
      throw new AppException('support.errors.notClaimed', HttpStatus.CONFLICT);
    }
    const released = await this.databases.db(market).$transaction(async (tx) => {
      const { count } = await tx.supportTicket.updateMany({
        where: {
          id: ticket.id,
          assigneeId: ticket.assigneeId,
          assigneeMarket: ticket.assigneeMarket,
        },
        data: { assigneeId: null, assigneeMarket: null, assignedAt: null },
      });
      if (count === 0) return false;
      await this.record(tx, market, auth, ticket, AUDIT_ACTIONS.supportTicketReleased, meta);
      return true;
    });
    if (!released) throw new AppException('payment.errors.conflict', HttpStatus.CONFLICT);
    return this.detail(market, publicId, auth);
  }

  /**
   * Görevli iletisi. İç not durumu değiştirmez. Kullanıcıya yanıt talebi kullanıcının
   * yanıtına bırakır (`PENDING_USER`), SLA süresini kapatır ve kullanıcıya bildirim gider.
   */
  async reply(
    market: Market,
    publicId: string,
    auth: AuthUser,
    input: DeskMessageInput,
    now = new Date(),
  ) {
    const ticket = await this.locate(market, publicId);
    if (ticket.status === 'CLOSED') throw closedError();
    const config = getMarketConfig(market).support;
    const body = messageBody(input.body, config);
    const db = this.databases.db(market);
    if (
      (await db.supportMessage.count({ where: { ticketId: ticket.id } })) >= SUPPORT_MESSAGES_MAX
    ) {
      throw new AppException('support.errors.tooManyMessages', HttpStatus.CONFLICT);
    }
    if (input.internal) {
      await db.supportMessage.create({
        data: {
          ticketId: ticket.id,
          author: 'STAFF',
          authorId: auth.userId,
          authorMarket: auth.market,
          internal: true,
          body,
          createdAt: now,
        },
      });
      return this.detail(market, publicId, auth, now);
    }
    await this.assertCanAnswer(ticket, auth);
    await db.$transaction(async (tx) => {
      await this.answer(tx, market, ticket, auth, body, now);
    });
    await this.notifications.notifySafely(
      { market, userId: ticket.userId },
      { type: 'supportReplied', data: ticketNotificationData(market, ticket) },
    );
    return this.detail(market, publicId, auth, now);
  }

  /** Öncelik ve konu (yanlış seçilmiş konu düzeltilir). */
  async update(
    market: Market,
    publicId: string,
    auth: AuthUser,
    input: DeskUpdateInput,
    meta: RequestMeta,
  ) {
    const ticket = await this.locate(market, publicId);
    if (ticket.status === 'CLOSED') throw closedError();
    if (input.category && !getMarketConfig(market).support.categories.includes(input.category)) {
      throw new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, {
        fields: [{ field: 'category', code: 'invalid' }],
      });
    }
    await this.databases.db(market).$transaction(async (tx) => {
      await tx.supportTicket.update({
        where: { id: ticket.id },
        data: {
          ...(input.priority ? { priority: input.priority } : {}),
          ...(input.category ? { category: input.category } : {}),
        },
      });
      await this.record(tx, market, auth, ticket, AUDIT_ACTIONS.supportTicketUpdated, meta, {
        ...(input.priority ? { priority: input.priority, fromPriority: ticket.priority } : {}),
        ...(input.category ? { category: input.category, fromCategory: ticket.category } : {}),
      });
    });
    return this.detail(market, publicId, auth);
  }

  /** Görevli talebi kapatır; isteğe bağlı son yanıt kullanıcıya iletilir. */
  async close(
    market: Market,
    publicId: string,
    auth: AuthUser,
    raw: string | undefined,
    meta: RequestMeta,
    now = new Date(),
  ) {
    const ticket = await this.locate(market, publicId);
    if (ticket.status === 'CLOSED') throw closedError();
    await this.assertCanAnswer(ticket, auth);
    const config = getMarketConfig(market).support;
    const body = raw !== undefined && raw.trim() !== '' ? messageBody(raw, config) : null;
    const closed = await this.databases.db(market).$transaction(async (tx) => {
      if (body) await this.answer(tx, market, ticket, auth, body, now);
      const { count } = await tx.supportTicket.updateMany({
        where: { id: ticket.id, status: { not: 'CLOSED' } },
        data: { status: 'CLOSED', closedAt: now, closedBy: 'STAFF', respondBy: null },
      });
      if (count === 0) return false;
      await tx.supportMessage.create({
        data: { ticketId: ticket.id, author: 'SYSTEM', body: 'closedByStaff', createdAt: now },
      });
      await this.record(tx, market, auth, ticket, AUDIT_ACTIONS.supportTicketClosed, meta);
      return true;
    });
    if (!closed) throw closedError();
    await this.notifications.notifySafely(
      { market, userId: ticket.userId },
      { type: 'supportClosed', data: { ...ticketNotificationData(market, ticket), by: 'STAFF' } },
    );
    return this.detail(market, publicId, auth, now);
  }

  /**
   * Görevli yanıtından sonra `autoCloseDays` gün yazmayan kullanıcının talebi kapanır (saatlik
   * iş). Her talep koşullu güncellenir: tekrar çalıştırılabilir, arada yazan kullanıcı kazanır.
   */
  async autoClose(market: Market, now = new Date()): Promise<number> {
    const config = getMarketConfig(market).support;
    const db = this.databases.db(market);
    const due = await db.supportTicket.findMany({
      where: { status: 'PENDING_USER', lastStaffAt: { lt: autoCloseBefore(config, now) } },
      orderBy: { lastStaffAt: 'asc' },
      take: AUTO_CLOSE_BATCH,
    });
    let closed = 0;
    for (const ticket of due) {
      const done = await db.$transaction(async (tx) => {
        const { count } = await tx.supportTicket.updateMany({
          where: { id: ticket.id, status: 'PENDING_USER', lastStaffAt: ticket.lastStaffAt },
          data: { status: 'CLOSED', closedAt: now, closedBy: 'AUTO', respondBy: null },
        });
        if (count === 0) return false;
        await tx.supportMessage.create({
          data: { ticketId: ticket.id, author: 'SYSTEM', body: 'closedAuto', createdAt: now },
        });
        return true;
      });
      if (!done) continue;
      closed += 1;
      await this.notifications.notifySafely(
        { market, userId: ticket.userId },
        {
          type: 'supportClosed',
          data: {
            ...ticketNotificationData(market, ticket),
            by: 'AUTO',
            days: config.autoCloseDays,
          },
        },
      );
    }
    if (closed > 0) this.logger.log(`${market}: ${closed} destek talebi otomatik kapandı`);
    return closed;
  }

  /** Kullanıcıya yanıt: sahipsiz talep üstlenilir; başkasının talebine yalnızca yönetici. */
  private async assertCanAnswer(ticket: SupportTicket, auth: AuthUser): Promise<void> {
    if (!ticket.assigneeId || mine(ticket, auth)) return;
    if (await this.isAdmin(auth)) return;
    throw new AppException('support.errors.assignedToOther', HttpStatus.CONFLICT);
  }

  private async answer(
    tx: Tx,
    market: Market,
    ticket: SupportTicket,
    auth: AuthUser,
    body: string,
    now: Date,
  ): Promise<void> {
    const { count } = await tx.supportTicket.updateMany({
      where: { id: ticket.id, status: { not: 'CLOSED' } },
      data: {
        status: 'PENDING_USER',
        respondBy: null,
        firstRespondedAt: ticket.firstRespondedAt ?? now,
        lastStaffAt: now,
        // Sahipsiz talebi yanıtlayan görevli üstlenir.
        ...(ticket.assigneeId
          ? {}
          : { assigneeId: auth.userId, assigneeMarket: auth.market, assignedAt: now }),
      },
    });
    if (count === 0) throw closedError();
    await tx.supportMessage.create({
      data: {
        ticketId: ticket.id,
        author: 'STAFF',
        authorId: auth.userId,
        authorMarket: auth.market,
        body,
        createdAt: now,
      },
    });
    if (!ticket.assigneeId) {
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.supportTicketClaimed,
        actorId: auth.userId,
        targetId: ticket.id,
        metadata: {
          viaReply: true,
          ...(auth.market !== market ? { actorMarket: auth.market } : {}),
        },
      });
    }
  }

  private assignee(ticket: SupportTicket, auth: AuthUser, names: Map<string, string>) {
    if (!ticket.assigneeId || !ticket.assigneeMarket) return null;
    return {
      name: names.get(`${ticket.assigneeMarket}:${ticket.assigneeId}`) ?? null,
      mine: mine(ticket, auth),
    };
  }

  /** Kullanıcı, görevli ve ileti yazarlarının görünen adları (`market:id` anahtarıyla). */
  private async names(
    market: Market,
    tickets: readonly SupportTicket[],
    messages: readonly MessageWithFiles[] = [],
  ): Promise<Map<string, string>> {
    const refs: StaffRef[] = [
      ...tickets.map((t) => ({ market, id: t.userId })),
      ...tickets.flatMap((t) =>
        t.assigneeId && t.assigneeMarket ? [{ market: t.assigneeMarket, id: t.assigneeId }] : [],
      ),
      ...messages.flatMap((m) =>
        m.authorId && m.authorMarket ? [{ market: m.authorMarket, id: m.authorId }] : [],
      ),
    ];
    const byMarket = new Map<Market, Set<string>>();
    for (const ref of refs) {
      byMarket.set(ref.market, (byMarket.get(ref.market) ?? new Set()).add(ref.id));
    }
    const names = new Map<string, string>();
    await Promise.all(
      [...byMarket].map(async ([m, ids]) => {
        const profiles = await this.databases.db(m).profile.findMany({
          where: { userId: { in: [...ids] } },
          select: { userId: true, displayName: true },
        });
        for (const p of profiles) names.set(`${m}:${p.userId}`, p.displayName);
      }),
    );
    return names;
  }

  private async locate(market: Market, publicId: string): Promise<SupportTicket> {
    const decoded = decodeId(publicId);
    if (decoded?.market !== market || !UUID.test(decoded.uuid)) throw notFound();
    const ticket = await this.databases
      .db(market)
      .supportTicket.findUnique({ where: { id: decoded.uuid } });
    if (!ticket) throw notFound();
    return ticket;
  }

  private async isAdmin(auth: AuthUser): Promise<boolean> {
    const user = await this.databases.db(auth.market).user.findUnique({
      where: { id: auth.userId },
      select: { staffRoles: true },
    });
    return user?.staffRoles.includes('ADMIN') ?? false;
  }

  private record(
    tx: Tx,
    market: Market,
    auth: AuthUser,
    ticket: SupportTicket,
    action: (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS],
    meta: RequestMeta,
    metadata: Record<string, unknown> = {},
  ) {
    const extra = { ...metadata, ...(auth.market !== market ? { actorMarket: auth.market } : {}) };
    return this.audit.record(tx, market, {
      action,
      actorId: auth.userId,
      targetId: ticket.id,
      meta,
      ...(Object.keys(extra).length > 0 ? { metadata: extra } : {}),
    });
  }
}
