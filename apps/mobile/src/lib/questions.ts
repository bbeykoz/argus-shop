import { isBlocked, type Market } from '@argus/types';
import type { PublicListing } from './api/listing-types';
import type { Me } from './api/types';

/** Şikâyet nedenleri (API `REVIEW_REPORT_REASONS`; metinler `review:reportReasons`). */
export const QUESTION_REPORT_REASONS = [
  'OFFENSIVE',
  'FALSE_CLAIM',
  'PERSONAL_DATA',
  'OFF_PLATFORM',
  'OTHER',
] as const;
export type QuestionReportReason = (typeof QUESTION_REPORT_REASONS)[number];

export type AskMode = 'ask' | 'login' | 'phone' | 'otherMarket' | 'closed';

/**
 * Soru sorma durumu (ADR-0108): form, giriş, telefon doğrulama, başka marketin hesabına açıklama
 * ya da hiçbiri (kendi ilanı, yayında olmayan ilan, yaptırımlı hesap).
 */
export function askMode(
  listing: Pick<PublicListing, 'status' | 'seller'>,
  market: Market,
  me: Me | null,
): AskMode {
  if (listing.status !== 'ACTIVE') return 'closed';
  if (!me) return 'login';
  if (me.id === listing.seller.id || isBlocked(me.status, 'startConversation')) return 'closed';
  if (me.market !== market) return 'otherMarket';
  return me.phoneVerified ? 'ask' : 'phone';
}
