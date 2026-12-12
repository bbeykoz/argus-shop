import type { Market } from '@argus/types';
import { HttpStatus } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';

export type Side = 'SELLER' | 'BUYER';

/** Sohbetin taraf bilgileri (veritabanı satırının alt kümesi). */
export interface ConversationParties {
  readonly sellerId: string;
  readonly buyerMarket: Market;
  readonly buyerId: string;
}

export interface Party {
  readonly market: Market;
  readonly userId: string;
}

export const conversationNotFound = () =>
  new AppException('messaging.errors.conversationNotFound', HttpStatus.NOT_FOUND);

/**
 * Kullanıcının sohbetteki tarafı. Satıcı ilanın (sohbetin) marketindedir; alıcı kendi
 * marketindedir (pazarlar arası mesajlaşma). Taraf değilse null. Mağaza adına çalışan yalnızca
 * satıcı tarafındadır.
 */
export function sideOf(auth: AuthUser, market: Market, parties: ConversationParties): Side | null {
  if (auth.market === market && auth.userId === parties.sellerId) return 'SELLER';
  // Mağaza adına çalışan alıcı tarafına geçemez (ADR-0058).
  if (!auth.actorId && auth.market === parties.buyerMarket && auth.userId === parties.buyerId) {
    return 'BUYER';
  }
  return null;
}

export const otherSide = (side: Side): Side => (side === 'SELLER' ? 'BUYER' : 'SELLER');

/** Bir taraftaki kullanıcı. */
export function partyOf(market: Market, parties: ConversationParties, side: Side): Party {
  return side === 'SELLER'
    ? { market, userId: parties.sellerId }
    : { market: parties.buyerMarket, userId: parties.buyerId };
}

/** Gelen kutusu imleci: son ileti zamanı ve sohbet kimliği (base64url JSON). */
export interface InboxCursor {
  readonly at: string;
  readonly id: string;
}

export function encodeCursor(cursor: InboxCursor): string {
  return Buffer.from(JSON.stringify([cursor.at, cursor.id])).toString('base64url');
}

export function decodeCursor(value: string | undefined): InboxCursor | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
    if (
      Array.isArray(parsed) &&
      parsed.length === 2 &&
      typeof parsed[0] === 'string' &&
      typeof parsed[1] === 'string' &&
      !Number.isNaN(Date.parse(parsed[0]))
    ) {
      return { at: parsed[0], id: parsed[1] };
    }
  } catch {
    // Bozuk imleç: aşağıda hata.
  }
  throw new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, {
    fields: [{ field: 'cursor', code: 'invalid' }],
  });
}
