import { encodeId, MARKETS, type Market } from '@argus/types';
import type { Prisma } from '../generated/prisma/client.js';
import type { Database, DatabaseRouter } from '../infra/database-router.js';
import { messagePhotoFile } from '../messaging/conversations.service.js';

type Tx = Prisma.TransactionClient | Database;

/** Dışa aktarma dosyasında sohbet başına en fazla bu kadar ileti (en yeniler). */
export const EXPORT_MESSAGES_PER_CONVERSATION = 500;
/** Dışa aktarma dosyasında en fazla bu kadar sohbet ve bildirim (en yeniler). */
export const EXPORT_CONVERSATIONS = 500;
export const EXPORT_NOTIFICATIONS = 500;

const photoFilesOf = (rows: readonly { photoKey: string | null }[]) =>
  rows.flatMap((r) =>
    r.photoKey ? [messagePhotoFile(r.photoKey, 320), messagePhotoFile(r.photoKey, 1600)] : [],
  );

/**
 * Satıcının ilanlarındaki sohbetleri (iki tarafın iletileri, teklifler, şikâyetler) siler ve
 * silinecek fotoğraf dosyalarını döndürür. İlan silinince sohbet de anlamsızlaşır (ADR-0029).
 * Veritabanındaki cascade'e güvenmeden açıkça siler: işlem içinde sıra belli olsun.
 */
export async function deleteSellerConversations(tx: Tx, sellerId: string): Promise<string[]> {
  const conversations = await tx.conversation.findMany({
    where: { sellerId },
    select: { id: true },
  });
  const ids = conversations.map((c) => c.id);
  if (ids.length === 0) return [];
  const where = { conversationId: { in: ids } };
  const photos = await tx.message.findMany({
    where: { ...where, photoKey: { not: null } },
    select: { photoKey: true },
  });
  await tx.messageReport.deleteMany({ where });
  await tx.message.deleteMany({ where });
  await tx.offer.deleteMany({ where });
  await tx.conversation.deleteMany({ where: { id: { in: ids } } });
  return photoFilesOf(photos);
}

/**
 * Alıcı olarak yazdığı sohbetlerde (sohbet ilanın marketindedir, her market taranır) kullanıcının
 * metin ve fotoğraf iletileri içeriksiz kalır; karşı tarafın iletileri ve teklifler kalır.
 * Şikâyet notları da silinir. Tekrar çalıştırılabilir. Silinecek fotoğraf dosyalarını döndürür.
 */
export async function redactBuyerMessages(
  databases: DatabaseRouter,
  buyerMarket: Market,
  buyerId: string,
  now: Date,
): Promise<string[]> {
  const files: string[] = [];
  for (const market of MARKETS) {
    const db = databases.db(market);
    const conversations = await db.conversation.findMany({
      where: { buyerMarket, buyerId },
      select: { id: true },
    });
    const ids = conversations.map((c) => c.id);
    if (ids.length === 0) continue;
    const mine = { conversationId: { in: ids }, side: 'BUYER' as const };
    await db.$transaction(async (tx) => {
      const photos = await tx.message.findMany({
        where: { ...mine, photoKey: { not: null } },
        select: { photoKey: true },
      });
      files.push(...photoFilesOf(photos));
      await tx.message.updateMany({
        where: { ...mine, kind: { in: ['TEXT', 'PHOTO'] }, redactedAt: null },
        data: { body: null, photoKey: null, warnings: [], redactedAt: now },
      });
      // Gelen kutusu özeti kullanıcının son iletisinden geliyorsa o da kalkar.
      await tx.conversation.updateMany({
        where: { id: { in: ids }, lastSide: 'BUYER', lastKind: { in: ['TEXT', 'PHOTO'] } },
        data: { lastPreview: '', lastKind: 'TEXT' },
      });
      await tx.messageReport.updateMany({ where: mine, data: { note: null } });
    });
  }
  return files;
}

/**
 * Aracılı siparişlerin sohbetinde (Faz 6e) kullanıcının yazdığı iletiler içeriksiz kalır; her
 * market taranır (görevli veya taraf başka marketin siparişinde yazmış olabilir). Sipariş mali
 * kayıt olarak kalır. Tekrar çalıştırılabilir.
 */
export async function redactOrderMessages(
  databases: DatabaseRouter,
  authorMarket: Market,
  authorId: string,
  now: Date,
): Promise<void> {
  for (const market of MARKETS) {
    await databases.db(market).orderMessage.updateMany({
      where: { authorMarket, authorId, redactedAt: null },
      data: { body: null, warnings: [], redactedAt: now },
    });
  }
}

/** Mesajlaşma ve bildirimlerin kullanıcının kendi marketindeki kişisel kayıtları. */
export async function deleteMessagingRecords(tx: Tx, userId: string): Promise<void> {
  const where = { userId };
  await tx.messagingStrike.deleteMany({ where });
  await tx.userBlock.deleteMany({ where: { blockerId: userId } });
  await tx.notificationDelivery.deleteMany({ where });
  await tx.notification.deleteMany({ where });
  await tx.notificationPreference.deleteMany({ where });
  await tx.pushDevice.deleteMany({ where });
}

interface ExportMessage {
  readonly at: Date;
  readonly fromMe: boolean | null;
  readonly kind: string;
  readonly text: string | null;
  readonly photo: string | null;
  readonly offer: {
    amountMinor: number;
    currency: string;
    status: string;
    swapTitle: string | null;
  } | null;
  readonly system: string | null;
}

/**
 * Dışa aktarma için kullanıcının taraf olduğu sohbetler: satıcı olarak kendi marketinde, alıcı
 * olarak her markette. İki tarafın metni ve teklifler; fotoğraf yalnızca dosya adıyla (bağlantı
 * yok). Karşı tarafın yalnızca görünen adı (ADR-0029).
 */
export async function exportConversations(
  databases: DatabaseRouter,
  market: Market,
  userId: string,
  displayName: (market: Market, userId: string) => Promise<string | null>,
) {
  const result = [];
  for (const conversationMarket of MARKETS) {
    const db = databases.db(conversationMarket);
    const conversations = await db.conversation.findMany({
      where: {
        OR: [
          ...(conversationMarket === market ? [{ sellerId: userId }] : []),
          { buyerMarket: market, buyerId: userId },
        ],
      },
      orderBy: { lastMessageAt: 'desc' },
      take: EXPORT_CONVERSATIONS,
    });
    for (const c of conversations) {
      const role = conversationMarket === market && c.sellerId === userId ? 'SELLER' : 'BUYER';
      const [listing, messages, counterpart] = await Promise.all([
        db.listing.findUnique({ where: { id: c.listingId }, select: { title: true } }),
        db.message.findMany({
          where: { conversationId: c.id },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: EXPORT_MESSAGES_PER_CONVERSATION,
          include: { offer: true },
        }),
        role === 'SELLER'
          ? displayName(c.buyerMarket, c.buyerId)
          : displayName(conversationMarket, c.sellerId),
      ]);
      result.push({
        id: encodeId(conversationMarket, c.id),
        market: conversationMarket,
        role,
        listingTitle: listing?.title ?? null,
        counterpart,
        createdAt: c.createdAt,
        messages: messages.reverse().map((m): ExportMessage => ({
          at: m.createdAt,
          fromMe: m.side === null ? null : m.side === role,
          kind: m.kind,
          text: m.body,
          photo: m.photoKey ? `${m.photoKey.split('/').at(-1)}.webp` : null,
          offer: m.offer && {
            amountMinor: Number(m.offer.amountMinor),
            currency: m.offer.currency,
            status: m.offer.status,
            swapTitle: m.offer.swapTitle,
          },
          system: m.systemCode,
        })),
      });
    }
  }
  return result;
}
