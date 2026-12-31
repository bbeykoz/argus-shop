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

/**
 * Vitrin kartında fiyatın üstündeki kısa bilgi satırı (göze çarpanlar 6): kök kategori → alanlar,
 * gösterim sırasıyla. İlan sayfalarında "2022 · 84.500 km · Dizel" ya da "3+1 · 152 m²" yazar.
 */
export type CardSpecKey = 'year' | 'km' | 'fuel' | 'rooms' | 'area' | 'hours';

export interface CardSpecField {
  readonly key: CardSpecKey;
  readonly type: 'NUMBER' | 'SELECT';
}

export const CARD_SPECS: Readonly<Record<string, readonly CardSpecField[]>> = {
  vehicles: [
    { key: 'year', type: 'NUMBER' },
    { key: 'km', type: 'NUMBER' },
    { key: 'fuel', type: 'SELECT' },
  ],
  realEstate: [
    { key: 'rooms', type: 'SELECT' },
    { key: 'area', type: 'NUMBER' },
  ],
  machinery: [
    { key: 'year', type: 'NUMBER' },
    { key: 'hours', type: 'NUMBER' },
  ],
};

/** Kategori anahtarının (ör. `vehicles.cars`) kökündeki bilgi satırı alanları; yoksa boş. */
export function cardSpecsForCategoryKey(key: string): readonly CardSpecField[] {
  return CARD_SPECS[key.split('.')[0] ?? ''] ?? [];
}
