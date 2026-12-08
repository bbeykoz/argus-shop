import type { Market } from '@argus/types';
import { z } from 'zod';
import type { ListingCard } from './listing-api';

/** Son gezilen ilanlardan saklanan en fazla kart. */
export const RECENT_MAX = 12;

/** Market başına ayrı liste: diğer marketin ilanı bu marketin ana sayfasında görünmez. */
export const recentStorageKey = (market: Market) => `argus:recent:${market}`;

const money = z.object({ amountMinor: z.number().int(), currency: z.string().length(3) });

const cardSchema = z.object({
  id: z.uuid(),
  slug: z.string().max(200),
  title: z.string().max(200),
  status: z.literal(['ACTIVE', 'SOLD']),
  price: money.nullable(),
  cover: z.url({ protocol: /^https?$/ }).nullable(),
  place: z.array(z.string().max(100)).max(2),
  safePayment: z.boolean(),
  publishedAt: z.string().nullable(),
});

/**
 * Tarayıcıdaki listeyi okur (Faz 3d kararı: yalnızca localStorage, sunucuya gitmez). Bozuk veya
 * eski biçimli öğeler atılır.
 */
export function parseRecent(raw: string | null): ListingCard[] {
  if (!raw) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  return data
    .flatMap((item) => {
      const parsed = cardSchema.safeParse(item);
      return parsed.success ? [parsed.data as ListingCard] : [];
    })
    .slice(0, RECENT_MAX);
}

/** Kartı başa ekler; aynı ilan bir kez, en fazla `RECENT_MAX`. */
export function addRecent(list: readonly ListingCard[], card: ListingCard): ListingCard[] {
  return [card, ...list.filter((item) => item.id !== card.id)].slice(0, RECENT_MAX);
}
