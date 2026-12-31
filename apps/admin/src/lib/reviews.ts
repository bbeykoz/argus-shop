import type { Locale } from '@argus/types';

/** Yorum moderasyonu (Faz 8i, ADR-0061): `GET /v1/admin/:market/reviews`. */

export type ReviewStatus = 'PUBLISHED' | 'PENDING' | 'HIDDEN';
export const REVIEW_DECISIONS = ['PUBLISH', 'HIDE', 'REMOVE_REPLY', 'REMOVE_PHOTOS'] as const;
export type ReviewDecision = (typeof REVIEW_DECISIONS)[number];

export interface ReviewParty {
  readonly id: string;
  readonly name: string | null;
}

export interface ReviewQueueItem {
  readonly id: string;
  readonly rating: number;
  readonly comment: string | null;
  readonly locale: Locale;
  readonly status: ReviewStatus;
  /** Tarayıcının işaret nedenleri (`moderation.reasons.*`). */
  readonly flags: readonly string[];
  readonly reply: string | null;
  readonly photos: readonly {
    readonly id: string;
    readonly thumb: string;
    readonly full: string;
  }[];
  readonly listingTitle: string;
  readonly seller: ReviewParty;
  readonly buyer: ReviewParty;
  readonly reports: readonly {
    readonly reason: string;
    readonly note: string | null;
    readonly createdAt: string;
  }[];
  readonly createdAt: string;
}

export interface ReviewQueue {
  readonly items: readonly ReviewQueueItem[];
  readonly nextPage: number | null;
}

/** Kuyruktaki yorum için yapılabilecek kararlar. */
export function decisionsFor(item: Pick<ReviewQueueItem, 'reply' | 'photos'>): ReviewDecision[] {
  return REVIEW_DECISIONS.filter((decision) => {
    if (decision === 'REMOVE_REPLY') return item.reply !== null;
    if (decision === 'REMOVE_PHOTOS') return item.photos.length > 0;
    return true;
  });
}

export const isReviewDecision = (value: unknown): value is ReviewDecision =>
  typeof value === 'string' && (REVIEW_DECISIONS as readonly string[]).includes(value);
