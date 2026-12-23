import { decodeId, encodeId, type Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { normalizeLine } from '../listings/listing-rules.js';
import { BlocksService } from './blocks.service.js';
import { otherSide, partyOf } from './conversation-access.js';
import { ConversationsService } from './conversations.service.js';
import { MessagingFraudService } from './messaging-fraud.service.js';
import { MESSAGE_REPORT_NOTE_MAX } from '@argus/types';
import type { MessageReportInput } from './messaging.schemas.js';

/** Moderatör kuyruğunda bir sayfadaki şikâyet; incelemede gösterilen en fazla ileti. */
export const MESSAGE_REPORT_PAGE = 20;
export const MESSAGE_REPORT_CONTEXT = 200;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const reportNotFound = () => new AppException('common.errors.notFound', HttpStatus.NOT_FOUND);

/**
 * Sohbet şikâyeti (Faz 4a) ve moderatör kuyruğu (Faz 4f, ADR-0029). Şikâyet sohbetin
 * marketinde tutulur; bir tarafın sohbette tek açık şikâyeti olur. İsteğe bağlı olarak karşı
 * tarafın tek iletisi gösterilir. Moderatör yalnızca şikâyet edilen sohbetin iletilerini görür;
 * her inceleme denetim kaydına yazılır.
 */
@Injectable()
export class MessageReportsService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly conversations: ConversationsService,
    private readonly blocks: BlocksService,
    private readonly fraud: MessagingFraudService,
    private readonly audit: AuditService,
  ) {}

  async report(auth: AuthUser, conversationId: string, input: MessageReportInput): Promise<void> {
    const located = await this.conversations.locate(auth, conversationId);
    const note = normalizeLine(input.note ?? '');
    if (note.length > MESSAGE_REPORT_NOTE_MAX) {
      throw new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, {
        fields: [{ field: 'note', code: 'too_big' }],
      });
    }
    if (input.reason === 'OTHER' && note.length === 0) {
      throw new AppException('messaging.errors.reportNoteRequired', HttpStatus.BAD_REQUEST, {
        fields: [{ field: 'note', code: 'too_small' }],
      });
    }
    const db = this.databases.db(located.market);
    let messageId: string | null = null;
    if (input.messageId !== undefined) {
      const decoded = decodeId(input.messageId);
      const message =
        decoded?.market === located.market
          ? await db.message.findFirst({
              where: { id: decoded.uuid, conversationId: located.conversation.id },
              select: { id: true, side: true },
            })
          : null;
      // Yalnızca karşı tarafın iletisi şikâyet edilir.
      if (!message || message.side === located.side) {
        throw new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, {
          fields: [{ field: 'messageId', code: 'invalid' }],
        });
      }
      messageId = message.id;
    }
    const open = await db.messageReport.findFirst({
      where: { conversationId: located.conversation.id, side: located.side, status: 'OPEN' },
      select: { id: true },
    });
    if (open) throw new AppException('messaging.errors.alreadyReported', HttpStatus.CONFLICT);
    try {
      await db.messageReport.create({
        data: {
          conversationId: located.conversation.id,
          side: located.side,
          messageId,
          reason: input.reason,
          note: note || null,
        },
      });
    } catch (error) {
      if ((error as { code?: unknown } | null)?.code === 'P2002') {
        throw new AppException('messaging.errors.alreadyReported', HttpStatus.CONFLICT);
      }
      throw error;
    }
  }

  // --- Moderatör kuyruğu ---------------------------------------------------------------------

  /** Açık şikâyetler, en eskisi önce (bekleme süresine göre adil sıra). */
  async queue(market: Market, page = 0) {
    const db = this.databases.db(market);
    const rows = await db.messageReport.findMany({
      where: { status: 'OPEN' },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      skip: page * MESSAGE_REPORT_PAGE,
      take: MESSAGE_REPORT_PAGE + 1,
    });
    const slice = rows.slice(0, MESSAGE_REPORT_PAGE);
    const conversations = await db.conversation.findMany({
      where: { id: { in: slice.map((r) => r.conversationId) } },
    });
    const listings = await db.listing.findMany({
      where: { id: { in: conversations.map((c) => c.listingId) } },
      select: { id: true, title: true },
    });
    const byConversation = new Map(conversations.map((c) => [c.id, c]));
    const titles = new Map(listings.map((l) => [l.id, l.title]));
    return {
      items: slice.map((r) => {
        const conversation = byConversation.get(r.conversationId);
        return {
          id: encodeId(market, r.id),
          reason: r.reason,
          note: r.note,
          reporterSide: r.side,
          hasMessage: r.messageId !== null,
          listingTitle: conversation ? (titles.get(conversation.listingId) ?? null) : null,
          crossMarket: conversation ? conversation.buyerMarket !== market : false,
          createdAt: r.createdAt.toISOString(),
        };
      }),
      nextPage: rows.length > MESSAGE_REPORT_PAGE ? page + 1 : null,
    };
  }

  /**
   * Şikâyet incelemesi: taraflar, ilan ve sohbetin son iletileri (fotoğraflar süreli adresle).
   * İnceleme denetim kaydına yazılır: özel yazışmayı kim, ne zaman okudu.
   */
  async detail(market: Market, publicId: string, actor: AuthUser, meta: RequestMeta) {
    const db = this.databases.db(market);
    const report = await this.find(market, publicId);
    const conversation = await db.conversation.findUnique({ where: { id: report.conversationId } });
    if (!conversation) throw reportNotFound();
    const [listing, messages, seller, buyer] = await Promise.all([
      db.listing.findUnique({
        where: { id: conversation.listingId },
        select: { id: true, title: true, status: true },
      }),
      db.message.findMany({
        where: { conversationId: conversation.id },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: MESSAGE_REPORT_CONTEXT,
        include: { offer: true },
      }),
      this.blocks.profile(partyOf(market, conversation, 'SELLER')),
      this.blocks.profile(partyOf(market, conversation, 'BUYER')),
    ]);
    const photos = await this.conversations.photoUrls(messages);
    await this.audit.record(db, market, {
      action: AUDIT_ACTIONS.messageReportViewed,
      actorId: actor.userId,
      targetId: report.id,
      meta,
      metadata: {
        conversationId: conversation.id,
        ...(actor.market !== market ? { actorMarket: actor.market } : {}),
      },
    });
    // Görünüm şikâyet edenin tarafından: `fromMe` = şikâyet eden.
    const located = { market, side: report.side };
    return {
      id: encodeId(market, report.id),
      reason: report.reason,
      note: report.note,
      status: report.status,
      reporterSide: report.side,
      reportedMessageId: report.messageId ? encodeId(market, report.messageId) : null,
      handledAt: report.handledAt?.toISOString() ?? null,
      createdAt: report.createdAt.toISOString(),
      listing: listing ? { ...listing, id: encodeId(market, listing.id) } : null,
      seller,
      buyer,
      messages: messages
        .reverse()
        .map((row) => this.conversations.messageView(located, row, photos)),
    };
  }

  /**
   * Kararı uygular. DISMISS: şikâyet kapanır. RESTRICT: şikâyet edilen taraf kendi marketinde
   * süreli kısıtlanır (ADR-0025 süresi), şikâyet `ACTIONED` olur.
   */
  async resolve(
    market: Market,
    publicId: string,
    decision: 'DISMISS' | 'RESTRICT',
    actor: AuthUser,
    meta: RequestMeta,
    now = new Date(),
  ): Promise<{ status: 'DISMISSED' | 'ACTIONED'; restrictedUntil: string | null }> {
    const db = this.databases.db(market);
    const report = await this.find(market, publicId);
    if (report.status !== 'OPEN') {
      throw new AppException('messaging.errors.reportClosed', HttpStatus.CONFLICT);
    }
    const conversation = await db.conversation.findUnique({ where: { id: report.conversationId } });
    if (!conversation) throw reportNotFound();
    const status = decision === 'RESTRICT' ? 'ACTIONED' : 'DISMISSED';
    const closed = await db.$transaction(async (tx) => {
      const { count } = await tx.messageReport.updateMany({
        where: { id: report.id, status: 'OPEN' },
        data: { status, handledById: actor.userId, handledAt: now },
      });
      if (count === 0) return false;
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.messageReportResolved,
        actorId: actor.userId,
        targetId: report.id,
        meta,
        metadata: {
          decision,
          conversationId: conversation.id,
          ...(actor.market !== market ? { actorMarket: actor.market } : {}),
        },
      });
      return true;
    });
    if (!closed) throw new AppException('messaging.errors.reportClosed', HttpStatus.CONFLICT);
    let restrictedUntil: Date | null = null;
    if (decision === 'RESTRICT') {
      const reported = partyOf(market, conversation, otherSide(report.side));
      restrictedUntil = await this.fraud.restrictByModerator(
        reported,
        actor,
        { reportId: encodeId(market, report.id) },
        now,
      );
    }
    return { status, restrictedUntil: restrictedUntil?.toISOString() ?? null };
  }

  private async find(market: Market, publicId: string) {
    const decoded = decodeId(publicId);
    if (!decoded || decoded.market !== market || !UUID.test(decoded.uuid)) throw reportNotFound();
    const report = await this.databases
      .db(market)
      .messageReport.findUnique({ where: { id: decoded.uuid } });
    if (!report) throw reportNotFound();
    return report;
  }
}
