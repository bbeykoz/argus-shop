import type { MessageWarning } from '@argus/config';
import type { Market, OfferStatus, Side } from '@argus/types';
import type { ListingCard, MoneyView } from './listing-types';

/** API'nin mesajlaşma görünümleri (ADR-0024, ADR-0027); web ile aynı sözleşme. */

export type { OfferStatus, Side } from '@argus/types';

export interface OfferView {
  readonly id: string;
  readonly side: Side;
  readonly fromMe: boolean;
  readonly amount: MoneyView;
  readonly status: OfferStatus;
  readonly expiresAt: string;
  readonly canRespond: boolean;
  /** Takas teklifi (ADR-0148): önerilen ilan; tutar farktır. */
  readonly swap?: { readonly title: string; readonly payer: 'ME' | 'THEM' | null } | null;
}

export type MessageKind = 'TEXT' | 'PHOTO' | 'OFFER' | 'SYSTEM';

export interface MessageView {
  readonly id: string;
  readonly kind: MessageKind;
  readonly side: Side | null;
  readonly fromMe: boolean;
  readonly body: string | null;
  readonly offer: OfferView | null;
  readonly systemCode: string | null;
  readonly warnings: readonly MessageWarning[];
  readonly photo: { readonly thumb: string; readonly full: string } | null;
  /** Gönderenin hesabı silindi: içerik kaldırıldı (KVKK, ADR-0029). */
  readonly redacted: boolean;
  readonly createdAt: string;
}

export interface Counterpart {
  readonly id: string;
  readonly market: Market;
  readonly displayName: string | null;
  readonly avatarUrl: string | null;
  readonly available: boolean;
}

export interface ConversationSummary {
  readonly id: string;
  readonly market: Market;
  readonly side: Side;
  readonly listing: (ListingCard & { readonly market: Market }) | null;
  readonly counterpart: Counterpart;
  readonly lastMessageAt: string;
  readonly lastKind: MessageKind | null;
  readonly lastPreview: string;
  readonly lastFromMe: boolean;
  readonly unread: number;
}

export interface ConversationDetail extends ConversationSummary {
  readonly blockedByMe: boolean;
  readonly blockedByThem: boolean;
  readonly readByThemAt: string | null;
  readonly offersEnabled: boolean;
}

export interface InboxPage {
  readonly items: readonly ConversationSummary[];
  readonly nextCursor: string | null;
}

export interface MessagePage {
  readonly items: readonly MessageView[];
  readonly nextBefore: string | null;
}

/** `POST /v1/realtime/tickets`: 60 sn'lik tek kullanımlık bağlantı bileti. */
export interface RealtimeTicket {
  readonly ticket: string;
  readonly expiresIn: number;
  readonly path: string;
}
