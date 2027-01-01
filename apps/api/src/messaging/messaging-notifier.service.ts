import type { NotificationType } from '@argus/config';
import { encodeId, type Currency, type Market } from '@argus/types';
import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { otherSide, partyOf, type Side } from './conversation-access.js';

type ConversationRow = Prisma.ConversationGetPayload<object>;
type MessageRow = Prisma.MessageGetPayload<{ include: { offer: true } }>;

/** Sohbet olayı → karşı tarafa bildirim türü. Teklif geri çekme ve diğer sistem iletileri yok. */
export function notificationTypeOf(row: MessageRow): NotificationType | null {
  if (!row.side) return null;
  // Takas teklifinin tutarı farktır: "x ₺ teklif etti" yazılmaz, yeni ileti bildirimi gider.
  if (row.offer?.swapTitle) return row.systemCode === 'offerWithdrawn' ? null : 'messageNew';
  switch (row.kind) {
    case 'TEXT':
    case 'PHOTO':
      return 'messageNew';
    case 'OFFER':
      return row.offer?.previousId ? 'offerCountered' : 'offerReceived';
    case 'SYSTEM':
      // Favorilere özel fiyatın kabulü de satıcı için kabul edilmiş tekliftir (ADR-0130).
      if (row.systemCode === 'offerAccepted' || row.systemCode === 'favoriteOfferAccepted') {
        return 'offerAccepted';
      }
      if (row.systemCode === 'offerRejected') return 'offerRejected';
      return null;
    default:
      return null;
  }
}

/**
 * Mesajlaşma bildirimleri (Faz 4e): yeni mesaj, teklif, karşı teklif, kabul, ret. Alıcı kendi
 * marketinde bildirim alır (pazarlar arası sohbette de). Mesaj metni bildirime konmaz: e-posta
 * ve push'ta yalnızca gönderen ve ilan adı görünür (oltalama metni sohbet dışına taşınmasın).
 */
@Injectable()
export class MessagingNotifier {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly notifications: NotificationsService,
  ) {}

  async onMessage(
    located: { readonly market: Market; readonly conversation: ConversationRow },
    row: MessageRow,
  ): Promise<void> {
    const type = notificationTypeOf(row);
    if (!type || !row.side) return;
    const { market, conversation } = located;
    const recipientSide: Side = otherSide(row.side);
    const recipient = partyOf(market, conversation, recipientSide);
    const sender = partyOf(market, conversation, row.side);
    const [listing, profile] = await Promise.all([
      this.databases.db(market).listing.findUnique({
        where: { id: conversation.listingId },
        select: { title: true },
      }),
      this.databases.db(sender.market).profile.findUnique({
        where: { userId: sender.userId },
        select: { displayName: true },
      }),
    ]);
    const conversationId = encodeId(market, conversation.id);
    const lastRead =
      recipientSide === 'SELLER' ? conversation.sellerLastReadAt : conversation.buyerLastReadAt;
    await this.notifications.notifySafely(recipient, {
      type,
      data: {
        conversationId,
        listingTitle: listing?.title ?? '',
        from: profile?.displayName ?? '',
        ...(row.offer && type !== 'messageNew'
          ? {
              amount: {
                amountMinor: Number(row.offer.amountMinor),
                currency: row.offer.currency as Currency,
              },
            }
          : {}),
      },
      ...(type === 'messageNew' ? { group: { key: `c:${conversationId}`, since: lastRead } } : {}),
      now: row.createdAt,
    });
  }
}
