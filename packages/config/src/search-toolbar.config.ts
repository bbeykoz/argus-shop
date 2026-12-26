/**
 * Sonuçların üstündeki araç çubuğu (giydirme b3, ADR-0104): kök kategori anahtarı → alanlar ve
 * hazır aralıklar. Alanın adı, birimi ve seçenekleri katalogdan gelir; çubukta yalnızca bulunulan
 * kategoride olan alanlar görünür (motosiklette kasa tipi yok).
 */
export type RangePreset =
  | { readonly min?: number; readonly max?: number }
  /** Bulunulan yıldan geriye (ör. son 5 yıl). */
  | { readonly lastYears: number };

export interface ToolbarField {
  /** Katalog alanı ya da `price`. */
  readonly key: string;
  /** Sayı alanında tek dokunuşla seçilen aralıklar; değerler alanın birimiyle. */
  readonly presets?: readonly RangePreset[];
}

export interface SearchToolbarConfig {
  readonly fields: readonly ToolbarField[];
  /** Kurumsal satıcı sekmesinin adı (çeviri anahtarı): galeri, emlak ofisi. */
  readonly businessSeller: 'dealer' | 'agency';
}

export const SEARCH_TOOLBARS: Readonly<Record<string, SearchToolbarConfig>> = {
  vehicles: {
    businessSeller: 'dealer',
    fields: [
      { key: 'year', presets: [{ lastYears: 3 }, { lastYears: 5 }, { lastYears: 10 }] },
      { key: 'km', presets: [{ max: 50_000 }, { max: 100_000 }, { max: 150_000 }] },
      { key: 'powerHp', presets: [{ max: 100 }, { min: 100, max: 150 }, { min: 150 }] },
      {
        key: 'engineCc',
        presets: [{ max: 1_300 }, { min: 1_300, max: 1_600 }, { min: 1_600, max: 2_000 }],
      },
      { key: 'price' },
      { key: 'rangeKm', presets: [{ min: 300 }, { min: 500 }] },
      { key: 'batteryKwh' },
      { key: 'fuel' },
      { key: 'gear' },
      { key: 'body' },
      { key: 'drive' },
    ],
  },
  realEstate: {
    businessSeller: 'agency',
    fields: [
      { key: 'price' },
      {
        key: 'area',
        presets: [{ max: 75 }, { min: 75, max: 120 }, { min: 120, max: 200 }, { min: 200 }],
      },
      { key: 'rooms' },
      { key: 'propertyType' },
      { key: 'zoning' },
      { key: 'completion' },
      { key: 'season' },
      { key: 'floorCount', presets: [{ max: 4 }, { min: 5, max: 9 }, { min: 10 }] },
      { key: 'buildingAge', presets: [{ max: 5 }, { max: 10 }, { max: 20 }] },
      { key: 'heating' },
      { key: 'titleStatus' },
    ],
  },
};

/** Kategori anahtarının (ör. `vehicles.cars`) kökündeki çubuk; yoksa null. */
export function toolbarForCategoryKey(key: string): SearchToolbarConfig | null {
  return SEARCH_TOOLBARS[key.split('.')[0] ?? ''] ?? null;
}

/** Hazır aralığın değerleri; `lastYears` verilen yıldan geriye sayılır. */
export function presetRange(
  preset: RangePreset,
  year: number,
): { readonly min?: number; readonly max?: number } {
  return 'lastYears' in preset ? { min: year - preset.lastYears } : preset;
}

/**
 * Marka aramasında yazılan başka adlar: kısaltma, eski ad ya da alt marka. Anahtar seçenek değeri.
 * Yazım farkı (büyük harf, aksan, Kiril) burada değil, karşılaştırmada giderilir.
 */
export const OPTION_ALIASES: Readonly<Record<string, readonly string[]>> = {
  volkswagen: ['vw', 'vosvos', 'фолксваген', 'фолцваген'],
  'mercedes-benz': ['mercedes', 'merc', 'maybach', 'amg', 'мерцедес', 'майбах'],
  'land-rover': ['range rover', 'rangerover', 'рейндж роувър', 'ленд роувър'],
  chevrolet: ['chevy', 'corvette', 'шевролет'],
  lada: ['vaz', 'ваз', 'жигули', 'zhiguli'],
  tofas: ['şahin', 'doğan', 'kartal', 'murat 124', 'murat 131'],
  citroen: ['citroën', 'ситроен'],
  'alfa-romeo': ['alfa'],
  mini: ['mini cooper', 'cooper'],
  'great-wall': ['gwm', 'ora', 'tank', 'грейт уол'],
  dongfeng: ['dfm'],
  'iran-khodro': ['ikco'],
  iveco: ['otoyol'],
  ssangyong: ['kgm', 'ssang yong'],
  'london-taxi': ['levc'],
  ds: ['ds automobiles'],
  bmw: ['бмв'],
  renault: ['рено'],
  peugeot: ['пежо'],
  hyundai: ['хюндай'],
  skoda: ['шкода'],
  nissan: ['нисан'],
  porsche: ['порше'],
  dacia: ['дачия'],
  jaguar: ['ягуар'],
  jeep: ['джип'],
  lexus: ['лексус'],
  chrysler: ['крайслер'],
  dodge: ['додж'],
  moskvich: ['москвич'],
  cupra: ['купра'],
};
