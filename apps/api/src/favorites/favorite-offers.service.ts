import { checkoutFulfillments, getMarketConfig } from '@argus/config';
import { slugify } from '@argus/i18n';
import { encodeId, listingSlugParam, type Currency, type Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { CatalogService, UUID } from '../catalog/catalog.service.js';
import { AppException } from '../common/app.exception.js';
import type { Prisma } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { BlocksService } from '../messaging/blocks.service.js';
import { ConversationsService, type Located } from '../messaging/conversations.service.js';
import type { FavoriteOfferData } from '../notifications/notification-render.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { offerBounds, referencePrice } from './favorite-offer-rules.js';

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
/** Satıcı ekranındaki geçmiş. */
export const OFFER_HISTORY = 10;
/** Bildirim gönderirken bir seferde okunan favori. */
export const RECIPIENT_BATCH = 500;

type Tx = Prisma.TransactionClient;

const listingNotFound = () => new AppException('listing.errors.notFound', HttpStatus.NOT_FOUND);
const conflict = (key: 'gone' | 'notActive' | 'noAudience' | 'tooSoon' | 'priceTooLow') =>
  new AppException(`listing.favoriteOffer.errors.${key}`, HttpStatus.CONFLICT);
const isUniqueViolation = (error: unknown) =>
  (error as { code?: unknown } | null)?.code === 'P2002';

/** Yayında, fiyatlı ve stoğu bitmemiş ilan. */
const sellable = <T extends { status: string; stock: number | null; priceMinor: bigint | null }>(
  listing: T,
): listing is T & { priceMinor: bigint } =>
  listing.status === 'ACTIVE' && listing.stock !== 0 && listing.priceMinor !== null;

/** Favorileyen alıcının gördüğü özel fiyat. */
export interface FavoriteOfferView {
  readonly id: string;
  readonly listingId: string;
  readonly amount: { readonly amountMinor: number; readonly currency: string };
  readonly expiresAt: string;
  /** İlan Güvenli Öde ile alınabiliyor; değilse (araç, emlak) kabul sohbeti açar. */
  readonly payable: boolean;
  /** Alıcı kabul ettiyse sohbet ve ödeme bağlantısı. */
  readonly accepted: {
    readonly conversationId: string;
    readonly checkoutOfferId: string | null;
  } | null;
}

/**
 * Favorilere özel fiyat (rakip farkı 2, ADR-0130). Satıcı, ilanı favorileyenlere süreli bir fiyat
 * verir. Satıcı kimlerin favorilediğini göremez, yalnızca sayıyı görür. Alıcı kabul ederse
 * sohbet açılır ve kabul edilmiş bir teklif oluşur; ödeme bilinen teklif akışıyla yürür.
 */
@Injectable()
export class FavoriteOffersService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly catalog: CatalogService,
    private readonly conversations: ConversationsService,
    private readonly blocks: BlocksService,
    private readonly notifications: NotificationsService,
  ) {}

  // --- Satıcı -------------------------------------------------------------------------------

  /** Satıcının ekranı: kaç kişiye gideceği, verilebilecek fiyat aralığı ve geçmiş. */
  async options(auth: AuthUser, listingId: string, now = new Date()) {
    const { market } = auth;
    const listing = await this.ownListing(auth, listingId);
    const rules = getMarketConfig(market).messaging.favoriteOffer;
    const db = this.databases.db(market);
    const [audience, history, bounds] = await Promise.all([
      this.audience(db, listing.id),
      db.favoriteOffer.findMany({
        where: { listingId: listing.id },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: OFFER_HISTORY,
        include: { _count: { select: { offers: true } } },
      }),
      this.bounds(db, market, listing, now),
    ]);
    const nextAt = this.nextAt(history[0], rules.cooldownHours);
    return {
      enabled: rules.enabled,
      listing: { id: listing.id, title: listing.title },
      price:
        listing.priceMinor === null
          ? null
          : { amountMinor: Number(listing.priceMinor), currency: listing.currency },
      active: sellable(listing),
      audience,
      bounds,
      hours: rules.hours,
      /** Yeni teklif bu andan önce verilemez. */
      nextAt: nextAt !== null && nextAt > now ? nextAt.toISOString() : null,
      offers: history.map((offer) => ({
        id: offer.id,
        amount: { amountMinor: Number(offer.amountMinor), currency: offer.currency },
        recipients: offer.recipients,
        accepted: offer._count.offers,
        status: offer.cancelledAt
          ? ('CANCELLED' as const)
          : offer.expiresAt <= now
            ? ('EXPIRED' as const)
            : ('LIVE' as const),
        createdAt: offer.createdAt.toISOString(),
        expiresAt: offer.expiresAt.toISOString(),
      })),
    };
  }

  async create(auth: AuthUser, listingId: string, amountMinor: number, now = new Date()) {
    const { market } = auth;
    const rules = getMarketConfig(market).messaging.favoriteOffer;
    const listing = await this.ownListing(auth, listingId);
    if (!rules.enabled) throw listingNotFound();
    await this.assertUnrestricted(auth);
    const row = await this.databases.db(market).$transaction(async (tx) => {
      // Aynı anda gelen iki istek bekleme süresini birlikte geçmesin.
      await tx.$queryRaw`SELECT "id" FROM "Listing" WHERE "id" = ${listing.id}::uuid FOR UPDATE`;
      const current = await tx.listing.findUniqueOrThrow({ where: { id: listing.id } });
      if (!sellable(current)) throw conflict('notActive');
      const last = await tx.favoriteOffer.findFirst({
        where: { listingId: listing.id },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      });
      const nextAt = this.nextAt(last, rules.cooldownHours);
      if (nextAt !== null && nextAt > now) throw conflict('tooSoon');
      const bounds = await this.bounds(tx, market, current, now);
      if (!bounds) throw conflict('priceTooLow');
      if (amountMinor < bounds.min || amountMinor > bounds.max) {
        throw new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, {
          fields: [
            { field: 'amountMinor', code: amountMinor < bounds.min ? 'too_small' : 'too_big' },
          ],
        });
      }
      const recipients = await this.audience(tx, listing.id);
      if (recipients === 0) throw conflict('noAudience');
      return tx.favoriteOffer.create({
        data: {
          listingId: listing.id,
          amountMinor: BigInt(amountMinor),
          currency: current.currency,
          recipients,
          expiresAt: new Date(now.getTime() + rules.hours * HOUR_MS),
          createdAt: now,
        },
      });
    });
    return { id: row.id, recipients: row.recipients, expiresAt: row.expiresAt.toISOString() };
  }

  /** Süren teklifi durdurur; kabul edilmiş teklifler geçerli kalır. */
  async cancel(auth: AuthUser, listingId: string, now = new Date()): Promise<void> {
    const listing = await this.ownListing(auth, listingId);
    await this.databases.db(auth.market).favoriteOffer.updateMany({
      where: { listingId: listing.id, cancelledAt: null, expiresAt: { gt: now } },
      data: { cancelledAt: now },
    });
  }

  /**
   * Bildirimleri gönderir (kuyruk işi) ve bildirilen kişi sayısını döner. Teklif önce
   * işaretlenir: iş yeniden çalışırsa kimse ikinci kez bildirim almaz.
   */
  async deliver(market: Market, id: string, now = new Date()): Promise<number> {
    const db = this.databases.db(market);
    const { count } = await db.favoriteOffer.updateMany({
      where: { id, notifiedAt: null, cancelledAt: null, expiresAt: { gt: now } },
      data: { notifiedAt: now },
    });
    if (count === 0) return 0;
    const offer = await db.favoriteOffer.findUniqueOrThrow({
      where: { id },
      include: { listing: { select: { id: true, title: true, sellerId: true } } },
    });
    const { listing } = offer;
    const data: FavoriteOfferData = {
      listing: listingSlugParam(slugify(listing.title), listing.id),
      listingTitle: listing.title,
      amount: { amountMinor: Number(offer.amountMinor), currency: offer.currency as Currency },
      hours: getMarketConfig(market).messaging.favoriteOffer.hours,
    };
    let sent = 0;
    let cursor: string | undefined;
    for (;;) {
      const page: { id: string; userId: string }[] = await db.favorite.findMany({
        where: {
          listingId: listing.id,
          notify: true,
          createdAt: { lte: offer.createdAt },
          user: { status: { in: ['ACTIVE', 'RESTRICTED'] } },
        },
        select: { id: true, userId: true },
        orderBy: { id: 'asc' },
        take: RECIPIENT_BATCH,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      const blocked = await this.blockedAmong(
        db,
        market,
        listing.sellerId,
        page.map((favorite) => favorite.userId),
      );
      for (const { userId } of page) {
        if (blocked.has(userId)) continue;
        await this.notifications.notifySafely({ market, userId }, { type: 'favoriteOffer', data });
        sent += 1;
      }
      if (page.length < RECIPIENT_BATCH) return sent;
      cursor = page.at(-1)!.id;
    }
  }

  // --- Alıcı --------------------------------------------------------------------------------

  /** Verilen ilanlardan alıcıya özel fiyatı süren olanlar (favoriler ve ilan sayfası). */
  async live(
    auth: AuthUser,
    listingIds: readonly string[],
    now = new Date(),
  ): Promise<Map<string, FavoriteOfferView>> {
    const { market, userId } = auth;
    const config = getMarketConfig(market);
    const result = new Map<string, FavoriteOfferView>();
    const ids = listingIds.filter((id) => UUID.test(id));
    if (ids.length === 0 || !config.messaging.favoriteOffer.enabled) return result;
    const db = this.databases.db(market);
    const rows = await db.favoriteOffer.findMany({
      where: {
        listingId: { in: ids },
        cancelledAt: null,
        expiresAt: { gt: now },
        listing: { status: 'ACTIVE', sellerId: { not: userId } },
      },
      include: {
        listing: { include: { favorites: { where: { userId }, select: { createdAt: true } } } },
        offers: {
          where: { conversation: { buyerMarket: market, buyerId: userId } },
          select: { id: true, conversationId: true },
        },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    const used = await this.usedOffers(
      db,
      rows.flatMap((row) => row.offers.map((offer) => offer.id)),
    );
    for (const row of rows) {
      const { listing } = row;
      const favorite = listing.favorites[0];
      const accepted = row.offers[0];
      if (result.has(listing.id) || !favorite || favorite.createdAt > row.createdAt) continue;
      if (!sellable(listing) || row.amountMinor >= listing.priceMinor) continue;
      if (accepted && used.has(accepted.id)) continue;
      const { byA, byB } = await this.blocks.between(
        { market, userId },
        { market, userId: listing.sellerId },
      );
      if (byA || byB) continue;
      const payable =
        config.payments.enabled &&
        listing.safePayment &&
        checkoutFulfillments(
          {
            delivery: listing.delivery,
            deposit: listing.depositMinor,
            categoryKeys: await this.catalog.categoryKeys(market, listing.categoryId),
          },
          config,
        ).some((fulfillment) => fulfillment !== 'DEPOSIT');
      result.set(listing.id, {
        id: row.id,
        listingId: listing.id,
        amount: { amountMinor: Number(row.amountMinor), currency: row.currency },
        expiresAt: row.expiresAt.toISOString(),
        payable,
        accepted: accepted
          ? {
              conversationId: encodeId(market, accepted.conversationId),
              checkoutOfferId: payable ? encodeId(market, accepted.id) : null,
            }
          : null,
      });
    }
    return result;
  }

  /**
   * Alıcı özel fiyatı kabul eder: sohbet (yoksa) açılır, satıcı tarafından verilmiş ve kabul
   * edilmiş bir teklif yazılır. Bekleyen başka teklif varsa yerini bu alır. İkinci kabul aynı
   * sonucu döner.
   */
  async accept(auth: AuthUser, id: string, now = new Date()) {
    const { market, userId } = auth;
    if (!UUID.test(id)) throw conflict('gone');
    const db = this.databases.db(market);
    const target = await db.favoriteOffer.findUnique({ where: { id }, include: { listing: true } });
    if (!target) throw conflict('gone');
    const view = (await this.live(auth, [target.listingId], now)).get(target.listingId);
    if (view?.id !== id) throw conflict('gone');
    if (view.accepted) return view.accepted;
    await this.assertUnrestricted(auth);
    const key = { listingId: target.listingId, buyerMarket: market, buyerId: userId };
    const written = await db
      .$transaction(async (tx) => {
        const conversation = await tx.conversation.upsert({
          where: { listingId_buyerMarket_buyerId: key },
          create: { ...key, sellerId: target.listing.sellerId },
          update: {},
        });
        await tx.offer.updateMany({
          where: { conversationId: conversation.id, status: 'PENDING' },
          data: { status: 'COUNTERED', respondedAt: now },
        });
        const offer = await tx.offer.create({
          data: {
            conversationId: conversation.id,
            listingId: target.listingId,
            side: 'SELLER',
            amountMinor: target.amountMinor,
            currency: target.currency,
            status: 'ACCEPTED',
            favoriteOfferId: target.id,
            expiresAt: target.expiresAt,
            respondedAt: now,
          },
        });
        // Teklif kartı sohbet özetini ve okundu bilgisini değiştirmez; onu kabul iletisi ilerletir.
        const card = await tx.message.create({
          data: {
            conversationId: conversation.id,
            side: 'SELLER',
            kind: 'OFFER',
            offerId: offer.id,
          },
        });
        const located: Located = { market, conversation, side: 'BUYER' };
        const notice = await this.conversations.append(
          located,
          {
            kind: 'SYSTEM',
            side: 'BUYER',
            offerId: offer.id,
            systemCode: 'favoriteOfferAccepted',
          },
          tx,
        );
        return { located, offer, card, notice };
      })
      .catch((error: unknown) => {
        if (isUniqueViolation(error)) return null;
        throw error;
      });
    if (!written) {
      // Aynı anda ikinci tıklama: ilkinin sonucu döner.
      const again = (await this.live(auth, [target.listingId], now)).get(target.listingId);
      if (!again?.accepted) throw conflict('gone');
      return again.accepted;
    }
    const { located, offer, card, notice } = written;
    // Kart yalnızca canlı ekrana gider; satıcıya tek bildirim kabul iletisinden üretilir.
    await this.conversations.publishMessage(located, { ...card, offer }, { notify: false });
    await this.conversations.publishMessage(located, { ...notice, offer });
    return {
      conversationId: encodeId(market, located.conversation.id),
      checkoutOfferId: view.payable ? encodeId(market, offer.id) : null,
    };
  }

  // --- Ortak --------------------------------------------------------------------------------

  private async ownListing(auth: AuthUser, listingId: string) {
    const listing = UUID.test(listingId)
      ? await this.databases
          .db(auth.market)
          .listing.findFirst({ where: { id: listingId, sellerId: auth.userId } })
      : null;
    if (!listing) throw listingNotFound();
    return listing;
  }

  /** Mesaj göndermekle aynı eşik; kısıtlı hesap toplu teklif veremez, yeni sohbet açamaz. */
  private async assertUnrestricted(auth: AuthUser): Promise<void> {
    if (await this.conversations.assertCanSend(auth)) {
      throw new AppException('messaging.errors.restricted', HttpStatus.FORBIDDEN);
    }
  }

  private audience(db: Tx, listingId: string): Promise<number> {
    return db.favorite.count({
      where: { listingId, user: { status: { in: ['ACTIVE', 'RESTRICTED'] } } },
    });
  }

  private nextAt(last: { readonly createdAt: Date } | null | undefined, hours: number) {
    return last ? new Date(last.createdAt.getTime() + hours * HOUR_MS) : null;
  }

  private async bounds(
    db: Tx,
    market: Market,
    listing: { readonly id: string; readonly priceMinor: bigint | null },
    now: Date,
  ) {
    if (listing.priceMinor === null) return null;
    const rules = getMarketConfig(market).messaging.favoriteOffer;
    const changes = await db.listingPriceChange.findMany({
      where: {
        listingId: listing.id,
        createdAt: { gte: new Date(now.getTime() - rules.referenceDays * DAY_MS) },
      },
      select: { oldPriceMinor: true, newPriceMinor: true },
    });
    return offerBounds(referencePrice(listing.priceMinor, changes), rules);
  }

  /** Siparişe dönüşmüş teklifler: fiyat kullanıldı, yeniden gösterilmez. */
  private async usedOffers(db: Tx, offerIds: readonly string[]): Promise<ReadonlySet<string>> {
    if (offerIds.length === 0) return new Set();
    const orders = await db.order.findMany({
      where: { offerId: { in: [...offerIds] } },
      select: { offerId: true },
    });
    return new Set(orders.flatMap((order) => (order.offerId ? [order.offerId] : [])));
  }

  /** Satıcıyla arasında (herhangi bir yönde) engel olan alıcılar. */
  private async blockedAmong(
    db: Tx,
    market: Market,
    sellerId: string,
    userIds: readonly string[],
  ): Promise<ReadonlySet<string>> {
    if (userIds.length === 0) return new Set();
    const rows = await db.userBlock.findMany({
      where: {
        blockedMarket: market,
        OR: [
          { blockerId: sellerId, blockedId: { in: [...userIds] } },
          { blockerId: { in: [...userIds] }, blockedId: sellerId },
        ],
      },
      select: { blockerId: true, blockedId: true },
    });
    return new Set(rows.map((row) => (row.blockerId === sellerId ? row.blockedId : row.blockerId)));
  }
}
