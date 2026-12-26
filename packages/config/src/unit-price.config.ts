/**
 * Metrekare fiyatı (giydirme b4): yalnızca satılan emlakta. Kiralıkta ve devremülkte fiyatın
 * dönemi olduğu için metrekareye bölmek yanıltır; kat karşılığında fiyat paylaşım oranıdır.
 */
export const UNIT_PRICE = {
  /** Alanı veren katalog anahtarı (m²). */
  attribute: 'area',
  categories: [
    'realEstate.housing.sale',
    'realEstate.commercial.sale',
    'realEstate.land.sale',
    'realEstate.building.sale',
    'realEstate.tourism.sale',
    'realEstate.projects',
  ],
} as const;

/** Bu tutarın altında kuruş da yazılır: ucuz tarlada fark kuruştadır. */
const WHOLE_FROM_MINOR = 100_00;

/** İlanın metrekare fiyatı (kuruş/cent); alanı ya da fiyatı yoksa ve kapsam dışıysa null. */
export function unitPriceMinor(
  categoryKey: string,
  priceMinor: number | null,
  area: unknown,
): number | null {
  if (!(UNIT_PRICE.categories as readonly string[]).includes(categoryKey)) return null;
  if (!priceMinor || typeof area !== 'number' || area <= 0) return null;
  const exact = priceMinor / area;
  return exact >= WHOLE_FROM_MINOR ? Math.round(exact / 100) * 100 : Math.round(exact);
}
