import { getMarketConfig } from '@argus/config';
import { decodeId, encodeId, type Locale } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { Prisma } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { ListingsService } from '../listings/listings.service.js';
import { BlocksService } from './blocks.service.js';
import type { SwapOfferInput } from './messaging.schemas.js';
import { otherSide, partyOf, sideOf } from './conversation-access.js';
import { ConversationsService, offerView, type Located } from './conversations.service.js';

type Tx = Prisma.TransactionClient;
type OfferRow = Prisma.OfferGetPayload<object>;

/** Teklif yanıtları ve sohbette görünen sistem iletisinin kodu. */
export const OFFER_SYSTEM_CODES = {
  ACCEPTED: 'offerAccepted',
  REJECTED: 'offerRejected',
  WITHDRAWN: 'offerWithdrawn',
} as const;

const offerNotFound = () =>
  new AppException('messaging.errors.offerNotFound', HttpStatus.NOT_FOUND);
const conflict = (
  key:
    'offerPending' | 'offerClosed' | 'listingUnavailable' | 'offersSameMarket' | 'swapUnavailable',
) => new AppException(`messaging.errors.${key}`, HttpStatus.CONFLICT);

/**
 * Sohbette fiyat teklifi (Faz 4a, ADR-0024). Sohbette bekleyen en fazla bir teklif olur. Karşı
 * taraf yeni tutar önerirse bekleyen teklif `COUNTERED` olur. Kabul edilen teklifin tutarı
 * kilitlenir; alıcı ödeme sayfasına gider (Güvenli Öde Faz 5). Pazarlar arası sohbette teklif yok.
 */
/** Yayında ve stoğu bitmemiş (stoksuz ilan tek üründür; ADR-0101). */
const purchasable = (listing: { readonly status: string; readonly stock?: number | null }) =>
  listing.status === 'ACTIVE' && listing.stock !== 0;

@Injectable()
export class OffersService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly conversations: ConversationsService,
    private readonly listings: ListingsService,
    private readonly blocks: BlocksService,
  ) {}

  async make(auth: AuthUser, conversationId: string, amountMinor: number, now = new Date()) {
    return this.create(auth, conversationId, { amountMinor }, now);
  }

  /**
   * Takas teklifi (ADR-0148): alıcı, takasa açık ilana yayındaki kendi ilanını önerir; tutar iki
   * ilan arasındaki farktır. Kabul anlaşmadır, ödeme sayfası açmaz: farkı ödeyen alıcı ürünü yalnızca
   * fark tutarına satın alamaz.
   */
  async makeSwap(auth: AuthUser, conversationId: string, input: SwapOfferInput, now = new Date()) {
    return this.create(auth, conversationId, { amountMinor: input.amountMinor, swap: input }, now);
  }

  private async create(
    auth: AuthUser,
    conversationId: string,
    { amountMinor, swap }: { readonly amountMinor: number; readonly swap?: SwapOfferInput },
    now: Date,
  ) {
    const located = await this.conversations.locate(auth, conversationId);
    if (located.conversation.buyerMarket !== located.market) throw conflict('offersSameMarket');
    await this.conversations.assertCanSend(auth);
    await this.conversations.assertNotBlocked(located);
    const db = this.databases.db(located.market);
    const listing = await db.listing.findUniqueOrThrow({
      where: { id: located.conversation.listingId },
      select: { status: true, currency: true, stock: true, swap: true },
    });
    if (!purchasable(listing)) throw conflict('listingUnavailable');
    const own = swap ? await this.ownSwap(auth, located, swap.listingId, listing.swap) : null;
    const config = getMarketConfig(located.market);
    if (amountMinor > config.listing.maxPriceMinor) {
      throw new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, {
        fields: [{ field: 'amountMinor', code: 'too_big' }],
      });
    }
    const offer = await db
      .$transaction(async (tx) => {
        const pending = await this.pending(tx, located, now);
        if (pending && pending.side === located.side) throw conflict('offerPending');
        if (pending) {
          await tx.offer.update({
            where: { id: pending.id },
            data: { status: 'COUNTERED', respondedAt: now },
          });
        }
        const created = await tx.offer.create({
          data: {
            conversationId: located.conversation.id,
            listingId: located.conversation.listingId,
            side: located.side,
            amountMinor: BigInt(amountMinor),
            currency: listing.currency,
            previousId: pending?.id ?? null,
            ...(own && {
              swapListingId: own.id,
              swapTitle: own.title,
              swapPayer: swap?.payer
                ? swap.payer === 'ME'
                  ? located.side
                  : otherSide(located.side)
                : null,
            }),
            expiresAt: new Date(now.getTime() + config.messaging.offerHours * 3_600_000),
          },
        });
        const message = await this.conversations.append(
          located,
          { kind: 'OFFER', side: located.side, offerId: created.id },
          tx,
        );
        return { created, message };
      })
      .catch((error: unknown) => {
        // Aynı anda iki teklif: kısmi benzersiz dizin ikinciyi keser.
        if ((error as { code?: unknown } | null)?.code === 'P2002') throw conflict('offerPending');
        throw error;
      });
    await this.conversations.publishMessage(located, { ...offer.message, offer: offer.created });
    return offerView(located, offer.created, now);
  }

  /** Alıcının takasa önerdiği ilan: kendisinin ve yayında; karşı ilan takasa açık. */
  private async ownSwap(auth: AuthUser, located: Located, listingId: string, open: boolean) {
    const own =
      open && located.side === 'BUYER'
        ? await this.databases.db(located.market).listing.findFirst({
            where: { id: listingId, sellerId: auth.userId },
            select: { id: true, title: true, status: true, stock: true },
          })
        : null;
    if (!own || !purchasable(own)) throw conflict('swapUnavailable');
    return own;
  }

  /** Bekleyen teklifi kabul: yalnızca alıcı taraf (teklifi yapmayan), ilan yayındayken. */
  async accept(auth: AuthUser, offerId: string, now = new Date()) {
    return this.respond(auth, offerId, 'ACCEPTED', now);
  }

  async reject(auth: AuthUser, offerId: string, now = new Date()) {
    return this.respond(auth, offerId, 'REJECTED', now);
  }

  /** Teklifi yapan geri çeker. */
  async withdraw(auth: AuthUser, offerId: string, now = new Date()) {
    return this.respond(auth, offerId, 'WITHDRAWN', now);
  }

  private async respond(
    auth: AuthUser,
    publicId: string,
    status: 'ACCEPTED' | 'REJECTED' | 'WITHDRAWN',
    now: Date,
  ) {
    const { located, offer } = await this.locateOffer(auth, publicId);
    const mine = offer.side === located.side;
    if (status === 'WITHDRAWN' ? !mine : mine) throw offerNotFound();
    if (status !== 'REJECTED') await this.conversations.assertCanSend(auth);
    if (status === 'ACCEPTED') await this.conversations.assertNotBlocked(located);
    const db = this.databases.db(located.market);
    const { updated, message } = await db.$transaction(async (tx) => {
      const pending = await this.pending(tx, located, now);
      if (pending?.id !== offer.id) throw conflict('offerClosed');
      if (status === 'ACCEPTED') {
        const listing = await tx.listing.findUniqueOrThrow({
          where: { id: offer.listingId },
          select: { status: true, stock: true },
        });
        if (!purchasable(listing)) throw conflict('listingUnavailable');
        if (offer.swapTitle) {
          const own = offer.swapListingId
            ? await tx.listing.findUnique({
                where: { id: offer.swapListingId },
                select: { status: true, stock: true },
              })
            : null;
          if (!own || !purchasable(own)) throw conflict('swapUnavailable');
        }
      }
      const row = await tx.offer.update({
        where: { id: offer.id },
        data: { status, respondedAt: now },
      });
      const appended = await this.conversations.append(
        located,
        {
          kind: 'SYSTEM',
          side: located.side,
          offerId: offer.id,
          systemCode: OFFER_SYSTEM_CODES[status],
        },
        tx,
      );
      return { updated: row, message: appended };
    });
    await this.conversations.publishMessage(located, { ...message, offer: updated });
    return {
      offer: offerView(located, updated, now),
      // Alıcı kabul ettiyse veya satıcı alıcının teklifini kabul ettiyse alıcı ödemeye gider.
      checkoutOfferId:
        status === 'ACCEPTED' && !updated.swapTitle ? encodeId(located.market, updated.id) : null,
    };
  }

  /**
   * Ödeme sayfası iskeleti (Faz 4; Güvenli Öde Faz 5): kabul edilmiş teklif, yalnızca alıcı.
   * Tutar teklifte kilitlidir.
   */
  async checkout(auth: AuthUser, locale: Locale, publicId: string) {
    const { located, offer } = await this.locateOffer(auth, publicId);
    if (located.side !== 'BUYER' || offer.status !== 'ACCEPTED' || offer.swapTitle) {
      throw offerNotFound();
    }
    const db = this.databases.db(located.market);
    const listing = await db.listing.findUniqueOrThrow({ where: { id: offer.listingId } });
    const [[card], seller] = await Promise.all([
      this.listings.cards(located.market, locale, [listing]),
      this.blocks.profile(partyOf(located.market, located.conversation, otherSide(located.side))),
    ]);
    return {
      offer: offerView(located, offer),
      conversationId: encodeId(located.market, located.conversation.id),
      listing: card ? { ...card, market: located.market } : null,
      seller,
      listingAvailable: purchasable(listing),
      safePayEnabled: getMarketConfig(located.market).payments.enabled,
    };
  }

  private async locateOffer(
    auth: AuthUser,
    publicId: string,
  ): Promise<{ located: Located; offer: OfferRow }> {
    const decoded = decodeId(publicId);
    if (!decoded) throw offerNotFound();
    const db = this.databases.db(decoded.market);
    const offer = await db.offer.findUnique({ where: { id: decoded.uuid } });
    const conversation = offer
      ? await db.conversation.findUnique({ where: { id: offer.conversationId } })
      : null;
    const side = conversation ? sideOf(auth, decoded.market, conversation) : null;
    if (!offer || !conversation || !side) throw offerNotFound();
    return {
      located: { market: decoded.market, conversation, side, actorId: auth.actorId },
      offer,
    };
  }

  /** Bekleyen teklif; süresi geçmişse `EXPIRED` yazılır ve yok sayılır. */
  private async pending(tx: Tx, located: Located, now: Date): Promise<OfferRow | null> {
    const row = await tx.offer.findFirst({
      where: { conversationId: located.conversation.id, status: 'PENDING' },
    });
    if (!row) return null;
    if (row.expiresAt <= now) {
      await tx.offer.update({ where: { id: row.id }, data: { status: 'EXPIRED' } });
      return null;
    }
    return row;
  }
}
