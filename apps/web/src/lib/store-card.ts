import type { ListingCard } from './listing-api';
import type { SearchState } from './search-url';

/** Fotoğrafın altındaki kampanya şeridi parçaları, gösterim sırasıyla (giydirme d1). */
export type RibbonKey = 'freeShipping' | 'fast';

export function storeRibbon(card: ListingCard): RibbonKey[] {
  return [
    ...(card.freeShipping ? (['freeShipping'] as const) : []),
    ...(card.store?.fast ? (['fast'] as const) : []),
  ];
}

/** Mağaza düzeni yalnızca etkin mağazanın ilanında; değilse ürün kartı çizilir. */
export function usesStoreCard(card: ListingCard): boolean {
  return Boolean(card.store);
}

/** Mağaza araması: mağaza süzgeci ya da yalnızca mağazaları getiren çip açık. */
export function isStoreSearch(state: SearchState): boolean {
  return Boolean(state.store || state.topRated || state.fast);
}

export const STORE_CHIPS = ['freeShipping', 'topRated', 'safePay', 'fast'] as const;
export type StoreChipKey = (typeof STORE_CHIPS)[number];

export interface StoreChip {
  readonly key: StoreChipKey;
  readonly active: boolean;
  /** Çipe basınca gidilecek durum (ilk sayfadan). */
  readonly next: SearchState;
}

/** Hızlı süzgeç çipleri: basınca kendi süzgecini açar ya da kapatır, diğerleri kalır. */
export function storeChips(state: SearchState): StoreChip[] {
  const { page: _page, ...first } = state;
  return STORE_CHIPS.map((key) => {
    const { [key]: active, ...rest } = first;
    return {
      key,
      active: active === true,
      next: active ? rest : { ...first, [key]: true as const },
    };
  });
}
