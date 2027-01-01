import type { BoardChoice } from '../generated/prisma/client.js';

/** Oyun ağırlığı: "olmaz" diyen biri varken öne geçmek zor olsun. */
const WEIGHT: Readonly<Record<BoardChoice, number>> = { LOVE: 2, MAYBE: 1, NO: -2 };

export interface BoardVote {
  readonly listingId: string;
  readonly choice: BoardChoice;
}

/**
 * Öne çıkan ilan: puanı en yüksek ve artıda olan. İki ilan eşitse öne çıkan yoktur: sayfa kimsenin
 * adına karar vermez.
 */
export function boardLeader(votes: readonly BoardVote[]): string | null {
  const scores = new Map<string, number>();
  for (const { listingId, choice } of votes) {
    scores.set(listingId, (scores.get(listingId) ?? 0) + WEIGHT[choice]);
  }
  const [first, second] = [...scores].sort((a, b) => b[1] - a[1]);
  if (!first || first[1] <= 0 || second?.[1] === first[1]) return null;
  return first[0];
}
