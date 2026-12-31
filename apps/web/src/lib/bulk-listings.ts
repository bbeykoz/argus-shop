import type { ListingAction } from '@argus/types';
import { isUuid } from './listing-api';

/** İlanlarım'da birden çok ilana uygulanabilen geçişler (göze çarpanlar 2). */
export const BULK_ACTIONS = ['publish', 'renew', 'activate', 'deactivate', 'sold'] as const;
export type BulkAction = (typeof BULK_ACTIONS)[number];

/** Tek seferde en çok ilan: bir sayfadaki ilan sayısı. */
export const BULK_MAX = 20;
/** Yüzdeyle fiyat değişikliğinin sınırları. */
export const PERCENT_LIMITS = { down: 90, up: 200 } as const;
export type PriceDirection = keyof typeof PERCENT_LIMITS;

export interface BulkItem {
  readonly id: string;
  readonly title: string;
  readonly priceMinor: number | null;
  readonly actions: readonly ListingAction[];
}

export interface PriceChange {
  readonly id: string;
  readonly priceMinor: number;
}

/** Seçilenlerden işlemin yapılabildiği ilanlar; fiyat, düzenlenebilen ve fiyatı olan ilanda. */
export function applicable(
  items: readonly BulkItem[],
  selected: ReadonlySet<string>,
  action: BulkAction | 'price',
): BulkItem[] {
  return items.filter(
    (item) =>
      selected.has(item.id) &&
      (action === 'price'
        ? item.priceMinor !== null && item.actions.includes('edit')
        : item.actions.includes(action)),
  );
}

/** Yüzde alanı: tam sayı ve sınırların içinde; değilse `null`. */
export function parsePercent(value: string, direction: PriceDirection): number | null {
  if (!/^\d{1,3}$/.test(value.trim())) return null;
  const percent = Number(value);
  return percent >= 1 && percent <= PERCENT_LIMITS[direction] ? percent : null;
}

/**
 * Yeni fiyat (kuruş/cent). 100 birim ve üstünde tam birime yuvarlanır (1.349 ₺; 1.349,10 ₺ değil),
 * altında kuruşuna kadar kalır. En az 1 kuruş.
 */
export function adjustPrice(
  priceMinor: number,
  percent: number,
  direction: PriceDirection,
): number {
  const factor = direction === 'down' ? 100 - percent : 100 + percent;
  const next = Math.round((priceMinor * factor) / 100);
  return next >= 10_000 ? Math.round(next / 100) * 100 : Math.max(1, next);
}

/** Tarayıcıdan gelen kimlikler: yalnızca UUID, tekil ve sınırın içinde. */
export function bulkIds(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter(isUuid))].slice(0, BULK_MAX) : [];
}

/** Tarayıcıdan gelen fiyatlar: geçerli kimlik ve pozitif tam sayı. */
export function bulkPrices(value: unknown): PriceChange[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (row): row is PriceChange =>
        typeof row === 'object' &&
        row !== null &&
        isUuid((row as PriceChange).id) &&
        Number.isSafeInteger((row as PriceChange).priceMinor) &&
        (row as PriceChange).priceMinor > 0,
    )
    .map(({ id, priceMinor }) => ({ id, priceMinor }))
    .slice(0, BULK_MAX);
}
