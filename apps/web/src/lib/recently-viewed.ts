import { addRecent as add, parseRecent as parse } from '@argus/types';
import type { ListingCard } from './listing-api';

/** Son gezilenler (Faz 3d); kural ortak pakette, mobil de kullanır. */
export { RECENT_MAX, recentStorageKey } from '@argus/types';

/** Tarayıcıdaki listeyi okur; bozuk veya eski biçimli öğeler atılır. */
export function parseRecent(raw: string | null): ListingCard[] {
  return parse(raw) as ListingCard[];
}

/** Kartı başa ekler; aynı ilan bir kez, en fazla `RECENT_MAX`. */
export function addRecent(list: readonly ListingCard[], card: ListingCard): ListingCard[] {
  return add(list, card);
}
