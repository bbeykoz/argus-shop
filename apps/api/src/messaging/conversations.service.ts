import { getMarketConfig, type MessageWarning } from '@argus/config';
import {
  decodeId,
  encodeId,
  MARKETS,
  MESSAGE_MAX,
  SERVER_EVENTS,
  type Locale,
  type Market,
  type ReadEvent,
} from '@argus/types';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { Prisma } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { normalizeText } from '../listings/listing-rules.js';
import { ListingsService } from '../listings/listings.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { StorageService } from '../storage/storage.service.js';
import { BlocksService } from './blocks.service.js';
import {
  conversationNotFound,
  decodeCursor,
  encodeCursor,
  otherSide,
  partyOf,
  sideOf,
  type Side,
} from './conversation-access.js';
import { MessagingFraudService } from './messaging-fraud.service.js';
import { MessagingNotifier } from './messaging-notifier.service.js';

/** Gelen kutusunda bir sayfadaki sohbet; sohbet ekranında bir sayfadaki ileti. */
export const INBOX_PAGE = 20;
export const MESSAGES_PAGE = 50;
/** Gelen kutusu özetinin uzunluğu. */
export const PREVIEW_MAX = 140;

type Tx = Prisma.TransactionClient;
type ConversationRow = Prisma.ConversationGetPayload<object>;
export type MessageRow = Prisma.MessageGetPayload<{ include: { offer: true } }>;

export interface MessageInput {
  readonly kind: 'TEXT' | 'OFFER' | 'SYSTEM' | 'PHOTO';
  readonly side: Side | null;
  readonly body?: string | null;
  readonly offerId?: string | null;
  readonly systemCode?: string | null;
  readonly warnings?: readonly MessageWarning[];
  /** Mesaj fotoğrafının ortak anahtarı (boyut ve uzantı eklenir). */
  readonly photoKey?: string | null;
}

/** Mesaj fotoğrafının gizli dosyaları: `<anahtar>-320.webp`, `<anahtar>-1600.webp`. */
export const messagePhotoFile = (key: string, size: 320 | 1600) => `${key}-${size}.webp`;
/** İmzalı fotoğraf adresinin ömrü (saniye). Sayfa yenilenince yenisi üretilir. */
export const PHOTO_URL_TTL_SECONDS = 15 * 60;

export interface PhotoUrls {
  readonly thumb: string;
  readonly full: string;
}

/** Sohbet bulunduğu marketiyle (kimlik `tr_<uuid>`). */
export interface Located {
  readonly market: Market;
  readonly conversation: ConversationRow;
  readonly side: Side;
  /** Mağaza adına yazan çalışan (ADR-0058); iletiye kaydedilir. */
  readonly actorId?: string;
}

const forbidden = (key: 'restricted' | 'phoneRequired' | 'blocked') =>
  new AppException(`messaging.errors.${key}`, HttpStatus.FORBIDDEN);
/** Kısıtlı hesap yeni sohbet açamaz (ADR-0048); süresizse destek yönlendirmesi. */
const restrictedFor = (until: Date | null, now: Date) =>
  until
    ? new AppException('messaging.errors.restrictedTemporary', HttpStatus.FORBIDDEN, {
        values: { hours: Math.max(1, Math.ceil((until.getTime() - now.getTime()) / 3_600_000)) },
      })
    : forbidden('restricted');

/**
 * İlana bağlı sohbetler ve iletiler (Faz 4a, ADR-0024). Sohbet ilanın marketinde tutulur;
 * alıcı başka marketten olabilir. Gönderen etkin olmalı, KYC seviyesi market ayarını
 * karşılamalı ve taraflar arasında engel olmamalı.
 */
@Injectable()
export class ConversationsService {
  private readonly logger = new Logger(ConversationsService.name);

  constructor(
    private readonly databases: DatabaseRouter,
    private readonly listings: ListingsService,
    private readonly blocks: BlocksService,
    private readonly fraud: MessagingFraudService,
    private readonly realtime: RealtimePublisher,
    private readonly storage: StorageService,
    private readonly notifier: MessagingNotifier,
  ) {}

  // --- Erişim ---------------------------------------------------------------------------------

  /** Kimlikten sohbet; kullanıcı taraf değilse 404 (sohbetin varlığı sızmaz). */
  async locate(auth: AuthUser, publicId: string): Promise<Located> {
    const decoded = decodeId(publicId);
    if (!decoded) throw conversationNotFound();
    const conversation = await this.databases
      .db(decoded.market)
      .conversation.findUnique({ where: { id: decoded.uuid } });
    if (!conversation) throw conversationNotFound();
    const side = sideOf(auth, decoded.market, conversation);
    if (!side) throw conversationNotFound();
    return { market: decoded.market, conversation, side, actorId: auth.actorId };
  }

  /**
   * Gönderen hesabı: etkin veya kısıtlı, KYC seviyesi yeterli. Kısıtlı hesap mevcut sohbetlerinde
   * yazmaya devam eder, yeni sohbet açamaz (ADR-0048); süresi dolan yaptırım hesap durumu
   * guard'ında kalkar. Hesap durumunu döner.
   */
  async assertCanSend(auth: AuthUser): Promise<{ readonly restrictedUntil: Date | null } | null> {
    const user = await this.databases.db(auth.market).user.findUnique({
      where: { id: auth.userId },
      select: { status: true, kycLevel: true, restrictedUntil: true },
    });
    if (!user || (user.status !== 'ACTIVE' && user.status !== 'RESTRICTED')) {
      throw forbidden('restricted');
    }
    if (user.kycLevel < getMarketConfig(auth.market).messaging.minKycLevel) {
      throw forbidden('phoneRequired');
    }
    return user.status === 'RESTRICTED' ? { restrictedUntil: user.restrictedUntil } : null;
  }

  /** İki taraf arasında engel varsa ileti gönderilmez. */
  async assertNotBlocked(located: Located): Promise<void> {
    const me = partyOf(located.market, located.conversation, located.side);
    const them = partyOf(located.market, located.conversation, otherSide(located.side));
    const { byA, byB } = await this.blocks.between(me, them);
    if (byA || byB) throw forbidden('blocked');
  }

  // --- Gönderme -------------------------------------------------------------------------------

  /**
   * İlan sayfasından ilk ileti: sohbet yoksa açılır, varsa iletiye eklenir. İlan yayında
   * olmalı ve gönderenin olmamalı. Saatlik yeni sohbet sınırı spam'e karşıdır.
   */
  async start(
    auth: AuthUser,
    market: Market,
    input: { readonly listingId: string; readonly text: string },
  ): Promise<{ id: string }> {
    const body = this.text(input.text);
    const restriction = await this.assertCanSend(auth);
    const db = this.databases.db(market);
    const listing = await db.listing.findUnique({
      where: { id: input.listingId },
      select: { id: true, status: true, sellerId: true, seller: { select: { status: true } } },
    });
    if (
      !listing ||
      listing.status !== 'ACTIVE' ||
      (listing.seller.status !== 'ACTIVE' && listing.seller.status !== 'RESTRICTED')
    ) {
      throw new AppException('listing.errors.notFound', HttpStatus.NOT_FOUND);
    }
    if (auth.market === market && listing.sellerId === auth.userId) {
      throw new AppException('messaging.errors.ownListing', HttpStatus.CONFLICT);
    }
    const key = { listingId: listing.id, buyerMarket: auth.market, buyerId: auth.userId };
    let conversation = await db.conversation.findFirst({ where: key });
    // Doğrulanmış sahte alan adı (ADR-0049) sohbet açılmadan reddedilir. Sohbet henüz yoksa ihlal
    // ilan kimliğiyle sayılır: alıcı ve ilan sohbeti belirler.
    await this.fraud.assertNoPhishing(auth, { market, id: conversation?.id ?? listing.id }, body);
    if (!conversation) {
      if (restriction) throw restrictedFor(restriction.restrictedUntil, new Date());
      await this.assertConversationQuota(auth);
      const parties = {
        sellerId: listing.sellerId,
        buyerMarket: auth.market,
        buyerId: auth.userId,
      };
      const { byA, byB } = await this.blocks.between(
        partyOf(market, parties, 'BUYER'),
        partyOf(market, parties, 'SELLER'),
      );
      if (byA || byB) throw forbidden('blocked');
      try {
        conversation = await db.conversation.create({
          data: { ...key, sellerId: listing.sellerId },
        });
      } catch (error) {
        if ((error as { code?: unknown } | null)?.code !== 'P2002') throw error;
        conversation = await db.conversation.findFirstOrThrow({ where: key });
      }
    }
    const located: Located = { market, conversation, side: 'BUYER' };
    await this.assertNotBlocked(located);
    await this.appendText(auth, located, body);
    return { id: encodeId(market, conversation.id) };
  }

  async send(auth: AuthUser, publicId: string, input: { readonly text: string }) {
    const body = this.text(input.text);
    const located = await this.locate(auth, publicId);
    await this.assertCanSend(auth);
    await this.assertNotBlocked(located);
    const message = await this.appendText(auth, located, body);
    return this.messageView(located, { ...message, offer: null });
  }

  /** Fotoğraflı iletilerin süreli, imzalı adresleri (fotoğraflar herkese açık değil). */
  async photoUrls(rows: readonly { photoKey: string | null }[]): Promise<Map<string, PhotoUrls>> {
    const keys = [...new Set(rows.flatMap((r) => (r.photoKey ? [r.photoKey] : [])))];
    const entries = await Promise.all(
      keys.map(async (key) => {
        const [thumb, full] = await Promise.all([
          this.storage.createDownload(messagePhotoFile(key, 320), PHOTO_URL_TTL_SECONDS),
          this.storage.createDownload(messagePhotoFile(key, 1600), PHOTO_URL_TTL_SECONDS),
        ]);
        return [key, { thumb, full }] as const;
      }),
    );
    return new Map(entries);
  }

  /**
   * Yeni iletiyi iki tarafın bütün bağlantılarına duyurur (ADR-0026) ve karşı tarafa bildirim
   * üretir (ADR-0028). İşlem kaydedildikten sonra çağrılır. Görünüm her tarafın kendi
   * bakışıyladır (`fromMe`). `notify: false` yalnızca canlı ekranı günceller.
   */
  async publishMessage(
    located: Pick<Located, 'market' | 'conversation'>,
    row: MessageRow,
    { notify = true }: { readonly notify?: boolean } = {},
  ): Promise<void> {
    const conversationId = encodeId(located.market, located.conversation.id);
    const photos = row.photoKey ? await this.photoUrls([row]) : undefined;
    for (const side of ['SELLER', 'BUYER'] as const) {
      const party = partyOf(located.market, located.conversation, side);
      this.realtime.toUser(
        encodeId(party.market, party.userId),
        SERVER_EVENTS.message,
        {
          conversationId,
          message: this.messageView({ market: located.market, side }, row, photos),
        },
        side === 'SELLER',
      );
    }
    if (!notify) return;
    // Bildirim hatası iletiyi geri almaz (ileti kaydedildi ve yayınlandı).
    await this.notifier.onMessage(located, row).catch((error: unknown) => {
      this.logger.error(`Mesaj bildirimi oluşturulamadı: ${String(error)}`);
    });
  }

  /**
   * Metin iletisi: doğrulanmış sahte alan adı varsa gönderilmez (ADR-0049); dolandırıcılık
   * taraması, uyarılar iletiyle saklanır; ihlal sayılır.
   */
  private async appendText(auth: AuthUser, located: Located, body: string) {
    const conversation = { market: located.market, id: located.conversation.id };
    await this.fraud.assertNoPhishing(auth, conversation, body);
    const warnings = this.fraud.scan(body);
    const message = await this.append(located, {
      kind: 'TEXT',
      side: located.side,
      body,
      warnings,
    });
    await this.fraud.strike(
      auth,
      { market: located.market, id: located.conversation.id },
      message.id,
      warnings,
    );
    await this.publishMessage(located, { ...message, offer: null });
    return message;
  }

  /**
   * İletiyi yazar ve sohbet özetini ilerletir (tek işlem). Gönderen kendi iletisine kadar
   * okumuş sayılır. `tx` verilirse o işlemde çalışır (teklif işlemleri).
   */
  async append(located: Located, input: MessageInput, tx?: Tx) {
    const write = async (client: Tx) => {
      const message = await client.message.create({
        data: {
          conversationId: located.conversation.id,
          side: input.side,
          kind: input.kind,
          body: input.body ?? null,
          offerId: input.offerId ?? null,
          systemCode: input.systemCode ?? null,
          warnings: [...(input.warnings ?? [])],
          photoKey: input.photoKey ?? null,
          actorId: located.actorId ?? null,
        },
      });
      await client.conversation.update({
        where: { id: located.conversation.id },
        data: {
          lastMessageAt: message.createdAt,
          lastKind: input.kind,
          lastSide: input.side,
          lastPreview: input.kind === 'TEXT' ? preview(input.body ?? '') : '',
          ...(input.side === 'SELLER' ? { sellerLastReadAt: message.createdAt } : {}),
          ...(input.side === 'BUYER' ? { buyerLastReadAt: message.createdAt } : {}),
        },
      });
      return message;
    };
    return tx ? write(tx) : this.databases.db(located.market).$transaction(write);
  }

  private text(raw: string): string {
    const body = normalizeText(raw);
    if (body.length === 0 || body.length > MESSAGE_MAX) {
      throw new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, {
        fields: [{ field: 'text', code: body.length === 0 ? 'too_small' : 'too_big' }],
      });
    }
    return body;
  }

  /** Son bir saatte açılan sohbetler (alıcı olarak, bütün marketlerde). */
  private async assertConversationQuota(auth: AuthUser): Promise<void> {
    const since = new Date(Date.now() - 3_600_000);
    const counts = await Promise.all(
      MARKETS.map((m) =>
        this.databases.db(m).conversation.count({
          where: { buyerMarket: auth.market, buyerId: auth.userId, createdAt: { gte: since } },
        }),
      ),
    );
    const total = counts.reduce((a, b) => a + b, 0);
    if (total >= getMarketConfig(auth.market).messaging.newConversationsPerHour) {
      throw new AppException('messaging.errors.tooManyConversations', HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  // --- Okuma ----------------------------------------------------------------------------------

  /** İletiler en yeniden eskiye; `before` imleci bir önceki sayfanın son iletisi. */
  async messages(auth: AuthUser, publicId: string, before?: string) {
    const located = await this.locate(auth, publicId);
    const db = this.databases.db(located.market);
    let cursor: { createdAt: Date; id: string } | null = null;
    if (before !== undefined) {
      const decoded = decodeId(before);
      const row = decoded
        ? await db.message.findFirst({
            where: { id: decoded.uuid, conversationId: located.conversation.id },
            select: { id: true, createdAt: true },
          })
        : null;
      if (!row) {
        throw new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, {
          fields: [{ field: 'before', code: 'invalid' }],
        });
      }
      cursor = row;
    }
    const rows = await db.message.findMany({
      where: {
        conversationId: located.conversation.id,
        ...(cursor
          ? {
              OR: [
                { createdAt: { lt: cursor.createdAt } },
                { createdAt: cursor.createdAt, id: { lt: cursor.id } },
              ],
            }
          : {}),
      },
      include: { offer: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: MESSAGES_PAGE + 1,
    });
    const page = rows.slice(0, MESSAGES_PAGE);
    const last = page.at(-1);
    const photos = await this.photoUrls(page);
    return {
      items: page.map((row) => this.messageView(located, row, photos)),
      nextBefore: rows.length > MESSAGES_PAGE && last ? encodeId(located.market, last.id) : null,
    };
  }

  /** Karşı tarafın iletilerini okundu sayar; okundu bilgisi iki tarafa da duyurulur. */
  async read(auth: AuthUser, publicId: string, now = new Date()): Promise<void> {
    const located = await this.locate(auth, publicId);
    await this.databases.db(located.market).conversation.update({
      where: { id: located.conversation.id },
      data: located.side === 'SELLER' ? { sellerLastReadAt: now } : { buyerLastReadAt: now },
    });
    const them = partyOf(located.market, located.conversation, otherSide(located.side));
    const event = (by: ReadEvent['by']): ReadEvent => ({
      conversationId: encodeId(located.market, located.conversation.id),
      by,
      at: now.toISOString(),
    });
    const sellerIsMe = located.side === 'SELLER';
    this.realtime.toUser(
      encodeId(them.market, them.userId),
      SERVER_EVENTS.read,
      event('them'),
      !sellerIsMe,
    );
    this.realtime.toUser(auth.publicId, SERVER_EVENTS.read, event('me'), sellerIsMe);
  }

  /** Tek sohbetin başlığı: ilan, karşı taraf, engel durumu. */
  async detail(auth: AuthUser, locale: Locale, publicId: string) {
    const located = await this.locate(auth, publicId);
    const [view] = await this.views(auth, locale, [located]);
    const me = partyOf(located.market, located.conversation, located.side);
    const them = partyOf(located.market, located.conversation, otherSide(located.side));
    const blocked = await this.blocks.between(me, them);
    const readByThem =
      located.side === 'SELLER'
        ? located.conversation.buyerLastReadAt
        : located.conversation.sellerLastReadAt;
    return {
      ...view!,
      blockedByMe: blocked.byA,
      blockedByThem: blocked.byB,
      // Okundu bilgisi: karşı tarafın son okuma zamanı; bu zamana kadarki iletilerim okundu.
      readByThemAt: readByThem?.toISOString() ?? null,
      // Pazarlar arası sohbette teklif ve Güvenli Öde yok (CLAUDE.md 6.1).
      offersEnabled: located.conversation.buyerMarket === located.market,
    };
  }

  /**
   * Gelen kutusu: satıcı olarak kendi marketimdeki, alıcı olarak bütün marketlerdeki sohbetler,
   * son iletiye göre. İmleç (zaman, kimlik) marketler arasında da sıralıdır.
   */
  async inbox(auth: AuthUser, locale: Locale, cursorValue?: string) {
    const cursor = decodeCursor(cursorValue);
    const after = cursor
      ? {
          OR: [
            { lastMessageAt: { lt: new Date(cursor.at) } },
            { lastMessageAt: new Date(cursor.at), id: { lt: cursor.id } },
          ],
        }
      : {};
    const located = (
      await Promise.all(
        MARKETS.map(async (market) => {
          // Mağaza adına çalışan yalnızca satıcı tarafını görür (sahibin alışları değil).
          const mine = [
            ...(auth.actorId ? [] : [{ buyerMarket: auth.market, buyerId: auth.userId }]),
            ...(market === auth.market ? [{ sellerId: auth.userId }] : []),
          ];
          if (mine.length === 0) return [];
          const rows = await this.databases.db(market).conversation.findMany({
            where: { AND: [{ OR: mine }, after] },
            orderBy: [{ lastMessageAt: 'desc' }, { id: 'desc' }],
            take: INBOX_PAGE + 1,
          });
          return rows.map((conversation) => ({
            market,
            conversation,
            side: sideOf(auth, market, conversation)!,
          }));
        }),
      )
    )
      .flat()
      .sort(
        (a, b) =>
          b.conversation.lastMessageAt.getTime() - a.conversation.lastMessageAt.getTime() ||
          (b.conversation.id < a.conversation.id ? -1 : 1),
      );
    const page = located.slice(0, INBOX_PAGE);
    const last = page.at(-1);
    return {
      items: await this.views(auth, locale, page),
      nextCursor:
        located.length > INBOX_PAGE && last
          ? encodeCursor({
              at: last.conversation.lastMessageAt.toISOString(),
              id: last.conversation.id,
            })
          : null,
    };
  }

  /** Okunmamış iletisi olan sohbet sayısı (başlıktaki rozet). */
  async unread(auth: AuthUser): Promise<{ conversations: number }> {
    const counts = await Promise.all(
      MARKETS.map(async (market) => {
        const rows = await this.databases.db(market).$queryRaw<{ count: bigint }[]>`
          SELECT COUNT(*)::bigint AS "count" FROM "Conversation" c
          WHERE (
            (${!auth.actorId} AND c."buyerMarket" = ${auth.market}::"Market"
              AND c."buyerId" = ${auth.userId}::uuid
              AND c."lastSide" = 'SELLER'
              AND (c."buyerLastReadAt" IS NULL OR c."buyerLastReadAt" < c."lastMessageAt"))
            OR (${market === auth.market} AND c."sellerId" = ${auth.userId}::uuid
              AND c."lastSide" = 'BUYER'
              AND (c."sellerLastReadAt" IS NULL OR c."sellerLastReadAt" < c."lastMessageAt"))
          )`;
        return Number(rows[0]?.count ?? 0);
      }),
    );
    return { conversations: counts.reduce((a, b) => a + b, 0) };
  }

  /**
   * Sohbet özetleri: ilan kartı, karşı taraf, son ileti, okunmamış ileti sayısı. Sorgular
   * sohbet başına değil market başına (Faz 9g-2 yük testi: gelen kutusu N+1 sorgusu).
   */
  private async views(auth: AuthUser, locale: Locale, located: readonly Located[]) {
    const markets = [...new Set(located.map((l) => l.market))];
    const [counterparts, perMarket] = await Promise.all([
      this.blocks.profiles(
        located.map(({ market, conversation, side }) =>
          partyOf(market, conversation, otherSide(side)),
        ),
      ),
      Promise.all(
        markets.map(async (market) => {
          const items = located.filter((l) => l.market === market);
          const db = this.databases.db(market);
          const [listingRows, unread] = await Promise.all([
            db.listing.findMany({
              where: { id: { in: [...new Set(items.map((l) => l.conversation.listingId))] } },
            }),
            this.unreadCounts(market, items),
          ]);
          const cards = await this.listings.cards(market, locale, listingRows);
          return { market, cards: new Map(cards.map((card) => [card.id, card])), unread };
        }),
      ),
    ]);
    const byMarket = new Map(perMarket.map((entry) => [entry.market, entry]));
    return located.map(({ market, conversation, side }, i) => {
      const { cards, unread } = byMarket.get(market)!;
      const card = cards.get(conversation.listingId);
      return {
        id: encodeId(market, conversation.id),
        market,
        side,
        listing: card ? { ...card, market } : null,
        counterpart: counterparts[i]!,
        lastMessageAt: conversation.lastMessageAt.toISOString(),
        lastKind: conversation.lastKind,
        lastPreview: conversation.lastPreview,
        lastFromMe: conversation.lastSide === side,
        unread: unread.get(conversation.id) ?? 0,
      };
    });
  }

  /** Karşı taraftan gelen, okunduktan sonraki iletiler: tek gruplu sayım sorgusu. */
  private async unreadCounts(market: Market, items: readonly Located[]) {
    const groups = await this.databases.db(market).message.groupBy({
      by: ['conversationId'],
      where: {
        OR: items.map(({ conversation, side }) => {
          const readAt =
            side === 'SELLER' ? conversation.sellerLastReadAt : conversation.buyerLastReadAt;
          return {
            conversationId: conversation.id,
            side: otherSide(side),
            ...(readAt ? { createdAt: { gt: readAt } } : {}),
          };
        }),
      },
      _count: { _all: true },
    });
    return new Map(groups.map((g) => [g.conversationId, g._count._all]));
  }

  messageView(
    located: Pick<Located, 'market' | 'side'>,
    row: MessageRow,
    photos?: ReadonlyMap<string, PhotoUrls>,
  ) {
    return {
      id: encodeId(located.market, row.id),
      kind: row.kind,
      side: row.side,
      fromMe: row.side === located.side,
      body: row.body,
      offer: row.offer ? offerView(located, row.offer) : null,
      systemCode: row.systemCode,
      warnings: row.warnings,
      photo: row.photoKey ? (photos?.get(row.photoKey) ?? null) : null,
      redacted: row.redactedAt !== null,
      createdAt: row.createdAt.toISOString(),
    };
  }
}

/** Teklif görünümü; süresi geçmiş bekleyen teklif `EXPIRED` görünür. */
export function offerView(
  located: Pick<Located, 'market' | 'side'>,
  offer: Prisma.OfferGetPayload<object>,
  now = new Date(),
) {
  const status = offer.status === 'PENDING' && offer.expiresAt <= now ? 'EXPIRED' : offer.status;
  return {
    id: encodeId(located.market, offer.id),
    side: offer.side,
    fromMe: offer.side === located.side,
    amount: { amountMinor: Number(offer.amountMinor), currency: offer.currency },
    status,
    expiresAt: offer.expiresAt.toISOString(),
    canRespond: status === 'PENDING' && offer.side !== located.side,
    swap: offer.swapTitle
      ? {
          listingId: offer.swapListingId,
          title: offer.swapTitle,
          payer: offer.swapPayer && (offer.swapPayer === located.side ? 'ME' : 'THEM'),
        }
      : null,
  };
}

/** Gelen kutusu özeti: tek satır, kelime sınırında kesilir. */
export function preview(text: string): string {
  const line = text.replace(/\s+/g, ' ').trim();
  if (line.length <= PREVIEW_MAX) return line;
  const cut = line.slice(0, PREVIEW_MAX - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > PREVIEW_MAX / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}
