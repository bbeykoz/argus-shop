/**
 * Ürün kartı bilgileri (giydirme c, ADR-0097): kök kategori anahtarı → kartta gösterilen alanlar.
 * `brand` büyük harfle başlığın üstünde, `condition` ve `size` çip olarak. Alan anahtarı ilanın
 * `attributes` anahtarıyla aynıdır; etiketler katalogdan gelir.
 */
export type CardField = 'brand' | 'condition' | 'size';

export const CARD_FIELDS: Readonly<Record<string, readonly CardField[]>> = {
  secondHand: ['brand', 'condition'],
  fashion: ['brand', 'condition', 'size'],
  cosmetics: ['brand'],
  supermarket: ['brand'],
};

/** Kategori anahtarının (ör. `fashion.shoes`) kökündeki kart alanları; yoksa boş. */
export function cardFieldsForCategoryKey(key: string): readonly CardField[] {
  return CARD_FIELDS[key.split('.')[0] ?? ''] ?? [];
}
