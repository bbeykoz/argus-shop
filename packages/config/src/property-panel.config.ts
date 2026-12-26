/**
 * Emlak sayfasının arama paneli (giydirme b4, ADR-0105): sekme → kategori ve sorulan alanlar.
 * Alan adları, birimleri ve seçenekleri katalogdan gelir; markette ya da kategoride olmayan alan
 * görünmez. Her sekmenin çizimi web uygulamasındadır (`components/property/scene`).
 */
export const PROPERTY_TAB_IDS = [
  'housing',
  'commercial',
  'land',
  'building',
  'timeshare',
  'tourism',
] as const;
export type PropertyTabId = (typeof PROPERTY_TAB_IDS)[number];

export interface PropertyTabConfig {
  readonly id: PropertyTabId;
  readonly categoryKey: string;
  /** Her zaman görünen alanlar (katalog anahtarları). */
  readonly fields: readonly string[];
  /** "Daha fazla seçenek" açılınca görünenler. */
  readonly more: readonly string[];
}

const tab = (
  id: PropertyTabId,
  fields: readonly string[],
  more: readonly string[],
): PropertyTabConfig => ({ id, categoryKey: `realEstate.${id}`, fields, more });

export const PROPERTY_TABS: readonly PropertyTabConfig[] = [
  tab('housing', ['propertyType', 'rooms'], ['area', 'buildingAge', 'heating', 'act16']),
  tab('commercial', ['propertyType', 'area'], ['buildingAge', 'heating']),
  tab('land', ['zoning', 'area'], ['titleStatus']),
  tab('building', ['floorCount', 'area'], ['buildingAge', 'heating']),
  tab('timeshare', ['season', 'stayNights'], ['rooms', 'area']),
  tab('tourism', ['propertyType', 'roomCount'], ['area', 'buildingAge', 'heating']),
];

export const isPropertyTabId = (value: unknown): value is PropertyTabId =>
  (PROPERTY_TAB_IDS as readonly unknown[]).includes(value);
