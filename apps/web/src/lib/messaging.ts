import type { MessageWarning } from '@argus/config';
import type { Locale, Market, OfferStatus, Side } from '@argus/types';
import type { ListingCard, MoneyView } from './listing-api';
import { outboundHref } from './links';

/** API'nin mesajlaşma görünümleri (ADR-0024, ADR-0027). */

export type { OfferStatus, Side } from '@argus/types';
export {
  counterpartName,
  lastReadMine,
  mergeMessages,
  QUICK_REPLIES,
  withLatestOffers,
} from '@argus/types';

export interface OfferView {
  readonly id: string;
  readonly side: Side;
  readonly fromMe: boolean;
  readonly amount: MoneyView;
  readonly status: OfferStatus;
  readonly expiresAt: string;
  readonly canRespond: boolean;
}

export interface MessageView {
  readonly id: string;
  readonly kind: 'TEXT' | 'PHOTO' | 'OFFER' | 'SYSTEM';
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
  readonly lastKind: MessageView['kind'] | null;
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

export interface MessagePage {
  readonly items: readonly MessageView[];
  readonly nextBefore: string | null;
}

export interface CheckoutView {
  readonly offer: OfferView;
  readonly conversationId: string;
  readonly listing: (ListingCard & { readonly market: Market }) | null;
  readonly seller: Counterpart;
  readonly listingAvailable: boolean;
  readonly safePayEnabled: boolean;
}

export type TextSegment =
  | { readonly type: 'text'; readonly text: string }
  | {
      readonly type: 'link';
      readonly text: string;
      readonly href: string;
      readonly external: boolean;
    };

const LINK =
  /\bhttps?:\/\/[^\s<>"]+|\bwww\.[^\s<>"]+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|info|io|me|co|bg|tr|eu|xyz|shop|online|site|app|link|ly)(?:\.(?:tr|bg))?(?:\/[^\s<>"]*)?/gi;

/**
 * İleti metnindeki bağlantılar (Faz 4, ADR-0025): platform bağlantısı doğrudan açılır, diğerleri
 * uyarı sayfasından geçer. Geçersiz bağlantı düz metin kalır. Sondaki noktalama bağlantıya
 * dahil edilmez.
 */
export function linkSegments(
  text: string,
  locale: Locale,
  platformHosts: readonly string[],
): TextSegment[] {
  const segments: TextSegment[] = [];
  let last = 0;
  for (const match of text.matchAll(LINK)) {
    const raw = match[0].replace(/[.,;:!?)\]]+$/, '');
    const start = match.index;
    const href = outboundHref(raw, locale, platformHosts);
    if (!href) continue;
    if (start > last) segments.push({ type: 'text', text: text.slice(last, start) });
    segments.push({ type: 'link', text: raw, href, external: href.startsWith('/') });
    last = start + raw.length;
  }
  if (last < text.length) segments.push({ type: 'text', text: text.slice(last) });
  return segments;
}
