import type { Market } from '@argus/types';
import { seededRandom } from '../bench/bench-generator.js';
import { stableId } from '../catalog/seed/stable-id.js';
import type { ConversationSide } from '../generated/prisma/client.js';
import type { Database } from '../infra/database-router.js';
import type { ActivityListing } from './demo-activity.js';
import { toneOf, type DemoLocale } from './demo-content.js';
import { DIALOGUES } from './demo-voices.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** Deneme hesabının alıcı ve satıcı olarak en çok bu kadar sohbeti olur. */
const PER_SIDE = 4;

interface DemoMessage {
  readonly id: string;
  readonly side: ConversationSide;
  readonly body: string;
  readonly createdAt: Date;
}

export interface DemoConversation {
  readonly id: string;
  readonly listingId: string;
  readonly sellerId: string;
  readonly buyerId: string;
  readonly messages: readonly DemoMessage[];
  /** Deneme hesabının tarafı; son ileti karşı taraftansa sohbet okunmamış görünür. */
  readonly ownerSide: ConversationSide;
}

/**
 * Deneme hesabının örnek sohbetleri (görsel 3): başka satıcıların ilanlarında alıcı, kendi
 * ilanlarında satıcı. Her sohbet ayrı satıcı ve ayrı türdedir; aynı girdi aynı kaydı verir.
 */
export function createDemoConversations(options: {
  readonly market: Market;
  readonly locale: DemoLocale;
  readonly listings: readonly ActivityListing[];
  readonly ownerId: string;
  readonly people: readonly string[];
  readonly now: Date;
}): DemoConversation[] {
  const { market, locale, listings, ownerId, now } = options;
  const buying: ActivityListing[] = [];
  const selling: ActivityListing[] = [];
  for (const listing of listings.toSorted((a, b) => a.id.localeCompare(b.id))) {
    if (listing.sellerId === ownerId) {
      if (selling.length < PER_SIDE) selling.push(listing);
    } else if (
      buying.length < PER_SIDE &&
      buying.every(
        (other) =>
          other.sellerId !== listing.sellerId &&
          toneOf(other.categoryKey) !== toneOf(listing.categoryKey),
      )
    ) {
      buying.push(listing);
    }
  }
  const others = options.people.filter((id) => id !== ownerId);
  const dialogues = DIALOGUES[locale];
  return [
    ...buying.map((listing) => ({ listing, buyerId: ownerId })),
    ...selling.map((listing, n) => ({ listing, buyerId: others[n % others.length]! })),
  ].map(({ listing, buyerId }, index) => {
    const random = seededRandom(Number.parseInt(listing.id.slice(0, 8), 16));
    const lines = dialogues[index % dialogues.length]!;
    // Son ileti yakın zamanda; öncekiler birkaç dakika aralıkla geriye gider.
    let at = now.getTime() - index * 5 * HOUR - Math.round((5 + random() * 50) * MINUTE);
    const messages = lines
      .map((body, n): DemoMessage => ({
        id: stableId(`demo:${market}:message:${listing.id}:${buyerId}:${n}`),
        side: n % 2 === 0 ? 'BUYER' : 'SELLER',
        body,
        createdAt: new Date(0),
      }))
      .toReversed()
      .map((message) => {
        const createdAt = new Date(at);
        at -= Math.round((2 + random() * 40) * MINUTE);
        return { ...message, createdAt };
      })
      .toReversed();
    return {
      id: stableId(`demo:${market}:conversation:${listing.id}:${buyerId}`),
      listingId: listing.id,
      sellerId: listing.sellerId,
      buyerId,
      ownerSide: buyerId === ownerId ? 'BUYER' : 'SELLER',
      messages,
    };
  });
}

/** Sohbetleri yazar; var olana dokunmaz. Eklenen sohbet sayısını döner. */
export async function writeDemoConversations(
  db: Database,
  market: Market,
  conversations: readonly DemoConversation[],
): Promise<number> {
  const known = new Set(
    (
      await db.conversation.findMany({
        where: {
          OR: conversations.map(({ listingId, buyerId }) => ({
            listingId,
            buyerId,
            buyerMarket: market,
          })),
        },
        select: { listingId: true, buyerId: true },
      })
    ).map((row) => `${row.listingId}:${row.buyerId}`),
  );
  const missing = conversations.filter((c) => !known.has(`${c.listingId}:${c.buyerId}`));
  await db.$transaction([
    db.conversation.createMany({
      data: missing.map(({ messages, ownerSide, ...conversation }) => {
        const last = messages.at(-1)!;
        // Karşı tarafın son iletisi deneme hesabında okunmamış durur.
        const read = messages.findLast((message) => message.side === ownerSide)?.createdAt ?? null;
        return {
          ...conversation,
          buyerMarket: market,
          createdAt: messages[0]!.createdAt,
          lastMessageAt: last.createdAt,
          lastKind: 'TEXT' as const,
          lastSide: last.side,
          lastPreview: last.body,
          buyerLastReadAt: ownerSide === 'BUYER' ? read : last.createdAt,
          sellerLastReadAt: ownerSide === 'SELLER' ? read : last.createdAt,
        };
      }),
    }),
    db.message.createMany({
      data: missing.flatMap(({ id, messages }) =>
        messages.map((message) => ({ ...message, conversationId: id, kind: 'TEXT' as const })),
      ),
    }),
  ]);
  return missing.length;
}
