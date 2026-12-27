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

/** Kartta azalan ("Son N ürün") ya da biten stok; bol stokta ve tek üründe rozet yok. */
export function stockBadge(card: ListingCard): { readonly left: number } | null {
  const left = card.stock?.left ?? null;
  return left === null ? null : { left };
}

/** Süren fiyat düşüşünün yüzdesi (aşağı yuvarlanır); düşüş yoksa null. */
export function dropPercent(card: ListingCard): number | null {
  const { price, previousPrice } = card;
  if (!price || !previousPrice || price.currency !== previousPrice.currency) return null;
  const saved = previousPrice.amountMinor - price.amountMinor;
  return saved > 0 ? Math.floor((saved * 100) / previousPrice.amountMinor) : null;
}

/** Mağaza düzeni yalnızca etkin mağazanın ilanında; değilse ürün kartı çizilir. */
export function usesStoreCard(card: ListingCard): boolean {
  return Boolean(card.store);
}

/** Mağaza araması: mağaza süzgeci ya da yalnızca mağazaları getiren çip açık. */
export function isStoreSearch(state: SearchState): boolean {
  return Boolean(state.store || state.topRated || state.fast);
}

export const STORE_CHIPS = ['freeShipping', 'topRated', 'safePay', 'fast', 'priceDrop'] as const;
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
      next: active
        ? rest
        : {
            ...first,
            [key]: true as const,
            // Fiyat düşüşü yalnızca mağaza ürünlerinde izlenir.
            ...(key === 'priceDrop' ? { store: true as const } : {}),
          },
    };
  });
}

/**
 * "Temizle": metin, kullanıcının seçtiği mağaza görünümü ve bölüm kalır, süzgeçler kalkar.
 * Seçilmemiş mağaza süzgeci eklenmez.
 */
export function clearedSearch(state: SearchState): SearchState {
  return {
    ...(state.q ? { q: state.q } : {}),
    ...(state.like ? { like: state.like } : {}),
    ...(state.store ? { store: true as const } : {}),
    ...(state.department ? { department: state.department } : {}),
    attributes: {},
  };
}
