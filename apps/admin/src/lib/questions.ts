import type { Locale } from '@argus/types';
import type { ReviewParty } from './reviews';

/** Soru moderasyonu (giydirme e3, ADR-0108): `GET /v1/admin/:market/questions`. */

export const QUESTION_DECISIONS = ['PUBLISH', 'HIDE', 'REMOVE_ANSWER'] as const;
export type QuestionDecision = (typeof QUESTION_DECISIONS)[number];

export interface QuestionQueueItem {
  readonly id: string;
  readonly text: string;
  readonly locale: Locale;
  readonly answer: string | null;
  readonly listingTitle: string;
  /** Hesabı silinmişse null. */
  readonly asker: ReviewParty | null;
  readonly seller: ReviewParty;
  readonly reports: readonly {
    readonly reason: string;
    readonly note: string | null;
    readonly createdAt: string;
  }[];
  readonly createdAt: string;
}

export interface QuestionQueue {
  readonly items: readonly QuestionQueueItem[];
  readonly nextPage: number | null;
}

/** Kuyruktaki soru için yapılabilecek kararlar. */
export function questionDecisions(item: Pick<QuestionQueueItem, 'answer'>): QuestionDecision[] {
  return QUESTION_DECISIONS.filter((d) => d !== 'REMOVE_ANSWER' || item.answer !== null);
}

export const isQuestionDecision = (value: unknown): value is QuestionDecision =>
  typeof value === 'string' && (QUESTION_DECISIONS as readonly string[]).includes(value);
