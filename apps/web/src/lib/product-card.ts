import { worldById, worldOfCategoryKey } from '@argus/config';
import type { ListingCard } from './listing-api';

/**
 * Ürün kartı ve ürün sayfası (giydirme c, dolap düzeni): şablonu `grid` olan dünyanın ve
 * mağazaların kendi kategorilerinde (kozmetik, süpermarket; giydirme d4)
 * klasik kartın yerine çizilir. Karar dünya yapılandırmasından gelir.
 */
export function usesProductCard(categoryKey: string | null | undefined): boolean {
  if (!categoryKey) return false;
  const world = worldOfCategoryKey(categoryKey);
  const template = world === null ? null : worldById(world)?.template;
  return template === 'grid' || template === 'store';
}

/** Fare üstündeki ikinci görsel: kapaktan farklı ilk fotoğraf; yoksa kart yakınlaşır. */
export function hoverPhoto(card: ListingCard): string | null {
  if (!card.cover) return null;
  return card.photos?.find((photo) => photo !== card.cover) ?? null;
}

export type ProductChipKey = 'condition' | 'freeShipping' | 'safePayment';

export interface ProductChip {
  readonly key: ProductChipKey;
  readonly text: string;
}

/** Kartın çipleri, gösterim sırasıyla; değeri olmayan çip listeye girmez. */
export function productChips(
  card: ListingCard,
  labels: { readonly freeShipping: string; readonly safePayment: string },
): ProductChip[] {
  const chips: ProductChip[] = [];
  const condition = card.facts?.condition;
  if (condition) chips.push({ key: 'condition', text: condition });
  if (card.freeShipping) chips.push({ key: 'freeShipping', text: labels.freeShipping });
  if (card.safePayment) chips.push({ key: 'safePayment', text: labels.safePayment });
  return chips;
}

/** Açıklama özeti (Hızlı bak): boşluklar tek boşluk, uzunsa kelime sınırında "…" ile kesilir. */
export function excerpt(text: string, max: number): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return `${(space > 0 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** "Satıcının diğer ürünleri": bulunulan ilan çıkarılır, en fazla `max` kart. */
export function otherListings<T extends { readonly id: string }>(
  items: readonly T[],
  exceptId: string,
  max: number,
): T[] {
  return items.filter((item) => item.id !== exceptId).slice(0, max);
}
