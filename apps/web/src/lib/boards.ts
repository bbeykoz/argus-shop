import type { ListingCard } from './listing-api';

/** Birlikte seçelim (ADR-0143). */
export const BOARD_CHOICES = ['LOVE', 'MAYBE', 'NO'] as const;
export type BoardChoice = (typeof BOARD_CHOICES)[number];

export interface BoardVoter {
  readonly id: string;
  readonly name: string;
  readonly votes: readonly { readonly listingId: string; readonly choice: BoardChoice }[];
}

export interface BoardView {
  readonly token: string;
  readonly title: string | null;
  readonly owner: { readonly id: string; readonly name: string };
  readonly expiresAt: string;
  readonly items: readonly ListingCard[];
  readonly voters: readonly BoardVoter[];
  /** Öne çıkan ilan; eşitlikte ya da oy yokken null. */
  readonly leader: string | null;
}

export interface MyBoard {
  readonly token: string;
  readonly title: string | null;
  readonly createdAt: string;
  readonly expiresAt: string;
  readonly items: number;
  readonly voters: number;
}

export const isBoardToken = (value: unknown): value is string =>
  typeof value === 'string' && /^[\w-]{16}$/.test(value);

/** İki ya da daha çok kişi oy verdi ve hepsi aynı ilanı beğendi. */
export function agreed(board: Pick<BoardView, 'leader' | 'voters'>): boolean {
  const { leader, voters } = board;
  return (
    leader !== null &&
    voters.length > 1 &&
    voters.every((voter) =>
      voter.votes.some((vote) => vote.listingId === leader && vote.choice === 'LOVE'),
    )
  );
}

/** İlana oy verenler, seçimleriyle. */
export const votesFor = (voters: readonly BoardVoter[], listingId: string) =>
  voters.flatMap((voter) => {
    const vote = voter.votes.find((v) => v.listingId === listingId);
    return vote ? [{ id: voter.id, name: voter.name, choice: vote.choice }] : [];
  });

/** Adın baş harfi (İ/ı kuralı dile göre). */
export const initial = (name: string, locale: string): string =>
  ([...name.trim()][0] ?? '?').toLocaleUpperCase(locale);

/**
 * Oy verenin anahtarı, yalnızca o listenin çerezinde: sonraki ziyarette oyunu değiştirebilir.
 * Sayfadaki kod okuyamaz (HttpOnly).
 */
export const boardCookieName = (token: string, secure: boolean): string =>
  `${secure ? '__Host-' : ''}argus_board_${token}`;

export interface BoardIdentity {
  readonly id: string;
  readonly secret: string;
}

export const boardCookieValue = ({ id, secret }: BoardIdentity): string => `${id}.${secret}`;

export function parseBoardCookie(value: string | undefined): BoardIdentity | null {
  const match = /^([\da-f-]{36})\.([\w-]{22})$/.exec(value ?? '');
  return match ? { id: match[1]!, secret: match[2]! } : null;
}
