import type { Locale } from '@argus/types';
import type { ReviewParty } from './reviews';

/** Alım ilanı moderasyonu (ADR-0134): `GET /v1/admin/:market/buy-requests`. */

export const BUY_REQUEST_DECISIONS = ['PUBLISH', 'HIDE'] as const;
export type BuyRequestDecision = (typeof BUY_REQUEST_DECISIONS)[number];

export interface BuyRequestQueueItem {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly locale: Locale;
  readonly buyer: ReviewParty;
  readonly reports: readonly {
    readonly reason: string;
    readonly note: string | null;
    readonly createdAt: string;
  }[];
  readonly createdAt: string;
}

export interface BuyRequestQueue {
  readonly items: readonly BuyRequestQueueItem[];
  readonly nextPage: number | null;
}
