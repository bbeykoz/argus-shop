import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { slugify } from '@argus/i18n';
import type { SeedOption, Text } from './catalog.data.js';

/**
 * Marka, seri ve model listesi (giydirme b3, ADR-0104). `scripts/vehicles` üretir: açık araç
 * sicili (RDW, CC0), Türkiye seri ağacı (ST Motors, MIT) ve elle yazılan TR/BG modelleri; lisanslar
 * `scripts/vehicles/SOURCES.md` içinde. Elle düzenlenmez; panelden genişletilir.
 */
interface VehicleBrand {
  readonly value: string;
  readonly label: string;
  readonly series: readonly {
    readonly value: string;
    readonly label: string;
    readonly models: readonly string[];
  }[];
}

const FILE = join(dirname(fileURLToPath(import.meta.url)), '../../../prisma/data/vehicles.json');
const BRANDS = JSON.parse(readFileSync(FILE, 'utf8')) as readonly VehicleBrand[];

const OTHER: Text = { tr: 'Diğer', bg: 'Друг', en: 'Other' };
const same = (label: string): Text => ({ tr: label, bg: label, en: label });

/** "3 Series" → "3 Serisi" / "Серия 3"; "C-Class" → "C Serisi" / "C-класа". */
function seriesLabel(label: string): Text {
  const series = /^(\S+)[ -]Series$/.exec(label)?.[1];
  if (series) return { tr: `${series} Serisi`, bg: `Серия ${series}`, en: label };
  const letter = /^([A-Z])-Class$/.exec(label)?.[1];
  if (letter) return { tr: `${letter} Serisi`, bg: `${letter}-класа`, en: label };
  return same(label);
}

const FUEL_MODELS: Readonly<Record<string, Text>> = {
  EV: { tr: 'Elektrikli', bg: 'Електрически', en: 'Electric' },
  Hydrogen: { tr: 'Hidrojen', bg: 'Водород', en: 'Hydrogen' },
};

export const VEHICLE_BRANDS: readonly SeedOption[] = [
  ...BRANDS.map((brand) => ({ value: brand.value, label: same(brand.label) })),
  { value: 'other', label: OTHER },
];

export const VEHICLE_SERIES: readonly SeedOption[] = [
  ...BRANDS.flatMap((brand) => [
    ...brand.series.map((series) => ({
      value: series.value,
      label: seriesLabel(series.label),
      parent: brand.value,
    })),
    { value: `${brand.value}-other`, label: OTHER, parent: brand.value },
  ]),
  { value: 'other-other', label: OTHER, parent: 'other' },
];

/** Modeli bilinmeyen seride alan boş kalır: model isteğe bağlıdır. */
export const VEHICLE_MODELS: readonly SeedOption[] = BRANDS.flatMap((brand) =>
  brand.series
    .filter((series) => series.models.length > 0)
    .flatMap((series) => [
      ...series.models.map((model) => ({
        value: `${series.value}-${slugify(model)}`,
        label: FUEL_MODELS[model] ?? same(model),
        parent: series.value,
      })),
      { value: `${series.value}-other`, label: OTHER, parent: series.value },
    ]),
);
