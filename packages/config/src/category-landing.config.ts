import { PROPERTY_TABS, type PropertyTabConfig } from './property-panel.config.js';

/**
 * Kök kategori sayfasının girişi (giydirme b3, ADR-0104): araçta "Aracını bul" seçicisi, emlakta
 * sahneli arama paneli (b4, ADR-0105); altında vitrin ızgarası, solda ilgili kategoriler. Markette kapalı kategori burada yazılı olsa da görünmez.
 */
export interface CategoryLanding {
  readonly finder?: {
    /** Seçicinin sekmeleri, sırayla; ilki açık gelir. */
    readonly categories: readonly string[];
    /** Adım adım seçimin ilk alanı ve aralık alanı (katalog anahtarları). */
    readonly option: string;
    readonly range: string;
  };
  readonly panel?: readonly PropertyTabConfig[];
  /** Soldaki "İlgili kategoriler". */
  readonly related: readonly string[];
  /** Vitrin ızgarasındaki en çok ilan. */
  readonly showcaseSize: number;
}

export const CATEGORY_LANDINGS: Readonly<Record<string, CategoryLanding>> = {
  vehicles: {
    finder: {
      categories: [
        'vehicles.cars',
        'vehicles.suv',
        'vehicles.electric',
        'vehicles.vans',
        'vehicles.motorcycles',
      ],
      option: 'brand',
      range: 'year',
    },
    related: ['parts', 'services', 'machinery'],
    showcaseSize: 21,
  },
  realEstate: {
    panel: PROPERTY_TABS,
    related: ['services', 'secondHand', 'machinery'],
    showcaseSize: 21,
  },
};

export function categoryLanding(key: string): CategoryLanding | null {
  return CATEGORY_LANDINGS[key] ?? null;
}
