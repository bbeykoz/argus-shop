/**
 * Tablo görünümünün sütunları (giydirme b1, ADR-0095): kök kategori anahtarı → ilan alanları.
 * Sütun adı ve birimi katalogdan (çeviri) gelir; burada yalnızca hangi alanların, hangi sırayla
 * gösterileceği ve karşılaştırmada hangi yönün "daha iyi" olduğu durur. Kökü burada olmayan
 * kategori tablo yerine galeri görünümüyle açılır.
 */
export interface ListingColumn {
  /** İlanın `attributes` anahtarı (ör. `km`). */
  readonly key: string;
  /** Karşılaştırmada en iyi değer: küçük (km) ya da büyük (yıl). Yoksa vurgulanmaz. */
  readonly better?: 'lower' | 'higher';
}

export const LISTING_COLUMNS: Readonly<Record<string, readonly ListingColumn[]>> = {
  vehicles: [
    { key: 'brand' },
    { key: 'series' },
    { key: 'model' },
    { key: 'year', better: 'higher' },
    { key: 'km', better: 'lower' },
    { key: 'color' },
  ],
  realEstate: [
    { key: 'propertyType' },
    { key: 'area', better: 'higher' },
    { key: 'rooms' },
    { key: 'zoning' },
    { key: 'season' },
    { key: 'floorCount' },
    { key: 'roomCount', better: 'higher' },
    { key: 'buildingAge', better: 'lower' },
  ],
  parts: [{ key: 'condition' }],
  machinery: [
    { key: 'year', better: 'higher' },
    { key: 'hours', better: 'lower' },
  ],
};

/** Kategori anahtarının (ör. `vehicles.cars`) kökündeki sütunlar; yoksa boş. */
export function columnsForCategoryKey(key: string): readonly ListingColumn[] {
  return LISTING_COLUMNS[key.split('.')[0] ?? ''] ?? [];
}
