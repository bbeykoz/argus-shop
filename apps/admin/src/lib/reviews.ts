import type { Locale } from '@argus/types';

/** Yorum moderasyonu (Faz 8i, ADR-0061): `GET /v1/admin/:market/reviews`. */

export type ReviewStatus = 'PUBLISHED' | 'PENDING' | 'HIDDEN';
export type ReviewDecision = 'PUBLISH' | 'HIDE' | 'REMOVE_REPLY';
export const REVIEW_DECISIONS: readonly ReviewDecision[] = ['PUBLISH', 'HIDE', 'REMOVE_REPLY'];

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
export function decisionsFor(item: Pick<ReviewQueueItem, 'status' | 'reply'>): ReviewDecision[] {
  return REVIEW_DECISIONS.filter((decision) => decision !== 'REMOVE_REPLY' || item.reply !== null);
}

export const isReviewDecision = (value: unknown): value is ReviewDecision =>
  typeof value === 'string' && (REVIEW_DECISIONS as readonly string[]).includes(value);
