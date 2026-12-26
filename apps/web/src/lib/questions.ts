import { decodeId, type Locale } from '@argus/types';

/** İlanda soru ve cevap (giydirme e3, ADR-0108): API görünümleri. */

export interface PublicQuestion {
  readonly id: string;
  readonly text: string;
  readonly locale: Locale;
  /** Maskeli ad ("B*** K***"); hesabı silinmişse null. */
  readonly author: string | null;
  readonly createdAt: string;
  readonly answer: string | null;
  readonly answeredAt: string | null;
}

/** `GET /v1/listings/:id/questions`. */
export interface QuestionPage {
  readonly enabled: boolean;
  readonly count: number;
  readonly items: readonly PublicQuestion[];
  readonly nextCursor: string | null;
}

/** Soru kimliği (`tr_<uuid>`); yol ve sorgu ekleme denemelerine karşı. */
export const isQuestionId = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[a-z]{2}_[0-9a-f-]{36}$/.test(value) &&
  decodeId(value) !== undefined;

/** Adresteki sonraki sayfa imleci; geçersizse undefined. */
export const questionCursor = (value: unknown): string | undefined =>
  isQuestionId(value) ? value : undefined;

export type AskState = 'ask' | 'login' | 'otherMarket' | 'closed';

/**
 * Ziyaretçinin soru sorma durumu: form, giriş bağlantısı, başka marketin hesabına açıklama ya da
 * hiçbiri (kendi ilanı, yayında olmayan ilan, yaptırımlı hesap).
 */
export function askState(input: {
  readonly signedIn: boolean;
  readonly sameMarket: boolean;
  readonly isOwner: boolean;
  readonly active: boolean;
  readonly blocked: boolean;
}): AskState {
  if (input.isOwner || !input.active || input.blocked) return 'closed';
  if (!input.signedIn) return 'login';
  return input.sameMarket ? 'ask' : 'otherMarket';
}
