import { matchesWords } from '@argus/i18n';
import { PUBLIC_STATUSES } from '../listings/listing-rules.js';

/** Favoriler listesinin sırası (ADR-0146); `drop`: kaydedildiğinden beri en çok ucuzlayan. */
export const FAVORITE_SORTS = ['newest', 'priceAsc', 'priceDesc', 'drop'] as const;
export type FavoriteSort = (typeof FAVORITE_SORTS)[number];
/** Gösterilenler: hepsi, fiyatı düşenler, yayından kalkanlar. */
export const FAVORITE_SHOWS = ['all', 'dropped', 'gone'] as const;
export type FavoriteShow = (typeof FAVORITE_SHOWS)[number];

export interface FavoriteView {
  readonly q?: string | undefined;
  readonly sort: FavoriteSort;
  readonly show: FavoriteShow;
}

export const DEFAULT_FAVORITE_VIEW: FavoriteView = { sort: 'newest', show: 'all' };

export const isDefaultView = (view: FavoriteView): boolean =>
  !view.q && view.sort === 'newest' && view.show === 'all';

export interface FavoriteRow {
  readonly id: string;
  readonly note: string | null;
  readonly priceAtSave: bigint | null;
  readonly listing: {
    readonly title: string;
    readonly status: string;
    readonly priceMinor: bigint | null;
  };
}

const isLive = (row: FavoriteRow) =>
  (PUBLIC_STATUSES as readonly string[]).includes(row.listing.status);

/** Kaydedildiğinden beri düşüş oranı; düşmediyse 0. */
export function dropRate(row: FavoriteRow): number {
  const { priceAtSave: saved, listing } = row;
  if (saved === null || saved <= 0n || listing.priceMinor === null) return 0;
  return listing.priceMinor >= saved ? 0 : Number(saved - listing.priceMinor) / Number(saved);
}

/**
 * Yeniden eskiye gelen satırları süzer ve sıralar. Yayından kalkan ilanın başlığı gösterilmediği
 * için başlığıyla aranmaz; kişinin kendi notuyla bulunur. Fiyatsız ve yayında olmayan sona kalır.
 */
export function arrangeFavorites<Row extends FavoriteRow>(
  rows: readonly Row[],
  { q, sort, show }: FavoriteView,
): Row[] {
  const found = rows.filter((row) => {
    if (show === 'gone' && isLive(row)) return false;
    if (show === 'dropped' && !(isLive(row) && dropRate(row) > 0)) return false;
    return !q || matchesWords(`${isLive(row) ? row.listing.title : ''} ${row.note ?? ''}`, q);
  });
  if (sort === 'newest') return found;
  const price = (row: Row) =>
    isLive(row) && row.listing.priceMinor !== null ? Number(row.listing.priceMinor) : null;
  const rank = (row: Row): number | null => {
    if (sort === 'drop') return isLive(row) ? -dropRate(row) : null;
    const value = price(row);
    return value === null ? null : sort === 'priceAsc' ? value : -value;
  };
  return found.toSorted((a, b) => (rank(a) ?? Infinity) - (rank(b) ?? Infinity) || 0);
}
