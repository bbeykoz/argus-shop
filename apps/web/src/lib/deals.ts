import { WORLD_IDS, type WorldId } from '@argus/config';
import type { ListingCard, MoneyView } from './listing-api';

/** `/v1/search/deals` öğesi ve yanıtı (ADR-0131). */
export interface DealListing extends ListingCard {
  /** Geniş kartın kapağı (800 piksel). */
  readonly coverMedium?: string | null;
}

export interface DealsResult {
  readonly items: readonly DealListing[];
  readonly total: number;
  /** Bu haftanın en büyük düşüşü (yüzde). */
  readonly best: number | null;
  readonly worlds: Readonly<Record<WorldId, number>>;
  readonly page: number;
  readonly size: number;
}

export const DEALS_PAGE_SIZE = 24;
/** API sınırıyla aynı. */
const PAGE_MAX = 50;
/** Kürsüdeki ilan sayısı; bundan az fırsat varken bütün ilanlar ızgarada durur. */
export const PODIUM = 3;
const PODIUM_MIN = 7;

export interface DealsState {
  readonly world: WorldId | null;
  readonly page: number;
}

type Query = Readonly<Record<string, string | string[] | undefined>>;

/** Adresten sekme ve sayfa; bilinmeyen değer yok sayılır. */
export function dealsState(query: Query): DealsState {
  const page = Number(query.page);
  return {
    world: WORLD_IDS.find((id) => id === query.world) ?? null,
    page: Number.isInteger(page) && page > 1 && page <= PAGE_MAX ? page : 1,
  };
}

/** Sekmenin ya da sayfanın adres sorgusu; varsayılan değer yazılmaz. */
export function dealsQuery({ world, page }: DealsState): Record<string, string> {
  return { ...(world ? { world } : {}), ...(page > 1 ? { page: String(page) } : {}) };
}

export function dealsApiPath({ world, page }: DealsState): string {
  const query = new URLSearchParams({ page: String(page), size: String(DEALS_PAGE_SIZE) });
  if (world) query.set('world', world);
  return `/v1/search/deals?${query}`;
}

export const lastDealsPage = (total: number): number =>
  Math.min(PAGE_MAX, Math.max(1, Math.ceil(total / DEALS_PAGE_SIZE)));

/** İlk sayfada en büyük üç düşüş kürsüde, kalanı ızgarada. */
export function splitDeals<T>(
  items: readonly T[],
  page: number,
): { readonly podium: readonly T[]; readonly rest: readonly T[] } {
  if (page > 1 || items.length < PODIUM_MIN) return { podium: [], rest: items };
  return { podium: items.slice(0, PODIUM), rest: items.slice(PODIUM) };
}

/** Önceki fiyata göre kalan fark; düşüş yoksa null. */
export function dealSaving(card: Pick<ListingCard, 'price' | 'previousPrice'>): MoneyView | null {
  const { price, previousPrice } = card;
  if (!price || !previousPrice || price.currency !== previousPrice.currency) return null;
  const amountMinor = previousPrice.amountMinor - price.amountMinor;
  return amountMinor > 0 ? { amountMinor, currency: price.currency } : null;
}
