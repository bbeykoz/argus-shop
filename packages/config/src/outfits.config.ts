/**
 * Kombin yap (ADR-0145): bir kombinin parçaları ve her parçanın katalog kategorisi. Yalnızca
 * mağaza ürünleri gösterilir; markette kapalı kategori kendiliğinden düşer. Elbise alt ve üst
 * parçanın ikisini de kapladığı için kombinde yoktur.
 */
export const OUTFIT_STYLES = ['women', 'men'] as const;
export type OutfitStyle = (typeof OUTFIT_STYLES)[number];

/** Gösterim sırasıyla; ilk üçü her kombinde vardır, son ikisi isteğe bağlıdır. */
export const OUTFIT_SLOTS = ['top', 'bottom', 'shoes', 'outer', 'extra'] as const;
export type OutfitSlot = (typeof OUTFIT_SLOTS)[number];
export const OUTFIT_OPTIONAL: readonly OutfitSlot[] = ['outer', 'extra'];

export const OUTFITS: Readonly<Record<OutfitStyle, Readonly<Record<OutfitSlot, string>>>> = {
  women: {
    top: 'fashion.women.tops',
    bottom: 'fashion.women.bottoms',
    shoes: 'fashion.shoes.women',
    outer: 'fashion.women.outerwear',
    extra: 'fashion.bags.bags',
  },
  men: {
    top: 'fashion.men.tops',
    bottom: 'fashion.men.bottoms',
    shoes: 'fashion.shoes.men',
    outer: 'fashion.men.outerwear',
    extra: 'fashion.bags.accessories',
  },
};

/** Ürünün kombindeki yeri; `path` kökten ürünün kategorisine anahtarlar. Kombine girmiyorsa null. */
export function outfitPlace(
  path: readonly string[],
): { readonly style: OutfitStyle; readonly slot: OutfitSlot } | null {
  for (const style of OUTFIT_STYLES) {
    const slot = OUTFIT_SLOTS.find((id) => path.includes(OUTFITS[style][id]));
    if (slot) return { style, slot };
  }
  return null;
}
