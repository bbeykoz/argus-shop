import { z } from 'zod';
import type { Market } from './market.js';

/** Son gezilen ilanlardan saklanan en fazla kart. */
export const RECENT_MAX = 12;

/**
 * Market başına ayrı liste: diğer marketin ilanı bu marketin ana sayfasında görünmez. Web'de
 * localStorage anahtarı, mobilde dosya adı.
 */
export const recentStorageKey = (market: Market) => `argus:recent:${market}`;

const money = z.object({ amountMinor: z.number().int(), currency: z.string().length(3) });

const recentCardSchema = z.object({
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

/** Cihazda saklanan ilan kartı (Faz 3d kararı: yalnızca cihazda, sunucuya gitmez). */
export type RecentCard = z.output<typeof recentCardSchema>;

/** Saklanan listeyi okur. Bozuk veya eski biçimli öğeler atılır. */
export function parseRecent(raw: string | null): RecentCard[] {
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
      const parsed = recentCardSchema.safeParse(item);
      return parsed.success ? [parsed.data] : [];
    })
    .slice(0, RECENT_MAX);
}

/** Kartı başa ekler; aynı ilan bir kez, en fazla `RECENT_MAX`. */
export function addRecent<T extends { readonly id: string }>(list: readonly T[], card: T): T[] {
  return [card, ...list.filter((item) => item.id !== card.id)].slice(0, RECENT_MAX);
}
