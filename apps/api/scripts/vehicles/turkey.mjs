/**
 * Türkiye pazarındaki motor ve sürüm adları: ST Motors'un "turkey-car-models-dataset" deposundaki
 * seri ağacı (MIT, bkz. `SOURCES.md`; 21 marka, 2012–2026). Araç kaydındaki modellerle birleşir.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const TURKEY_FILE = 'turkey-series-tree.json';
export const TURKEY_URL =
  'https://raw.githubusercontent.com/tankilicresul/turkey-car-models-dataset/9619dd0b3640efc3fa6c964e96dc79385e8b037c/data/otomobil-seri-agaci-2026.json';

const plain = (text) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i')
    .toUpperCase();
/** Yazım farkı olmadan karşılaştırma: "1.5 BlueDCI" ve "1.5 Blue dCi" aynıdır. */
export const modelKey = (text) => plain(text).replace(/[^A-Z0-9+]/g, '');

/** Kaynaktaki seri başka adla ya da birkaç seriye dağılmış; `null`: bizde ayrı seriler var. */
const SERIES = {
  Audi: { RS: null, 'S Serisi': null },
  BMW: { 'i Serisi': null, 'M Serisi': null, 'Z Serisi': null },
  Citroën: { 'C4 Grand Picasso': 'Grand C4 Picasso' },
  'DS Automobiles': { No4: 'N°4' },
  Fiat: { '500 Ailesi': null },
  Mazda: { MX: null },
  'Mercedes-Benz': { 'Maybach S': null, 'SLS AMG': null },
  Opel: { 'Astra-e': null },
  Peugeot: { '206 +': '206', 'e-208': null, 'e-308': null },
  Hyundai: { 'i20 Active': 'i20', 'i20 Troy': 'i20' },
  Renault: { 'Fluence Z.E.': null, 'Scenic EV': null, 'R5 E-Tech': '5 E-Tech' },
};
/** Seçilen serinin adı modele taşınır (i20 › "Active 1.4 MPI"). */
const PREFIX = { 'i20 Active': 'Active ', 'i20 Troy': 'Troy ' };
const BRANDS = { 'DS Automobiles': 'ds', Citroën: 'citroen' };

const SPELLING = [
  [/\bMjet\b/i, 'Multijet'],
  [/\bBlue ?DCI\b/i, 'Blue dCi'],
  [/\bBlueHDI\b/i, 'BlueHDi'],
  [/\bTCE\b/i, 'TCe'],
  [/\bSCE\b/i, 'SCe'],
  [/\bPuretech\b/i, 'PureTech'],
  [/\bSport ?Tourer\b/i, 'Sport Tourer'],
  [/\bCRDI\b/i, 'CRDi'],
  [/\bGDI\b/i, 'GDi'],
  [/^(\d\.\d+)L /, '$1 '],
  [/^(\d\.\d+)i /, '$1 '],
];

function modelOf(row) {
  // Gövde ("A3 Sedan") ayrı alandır; motor alt basamakta durur.
  const text = row.sub_series_2 ?? row.sub_series_1;
  if (!text || !/^(EV)?\d|^Sole \d/.test(text) || / Long$|TDSI/.test(text)) return null;
  const model = SPELLING.reduce((name, [from, to]) => name.replace(from, to), text.trim());
  return `${PREFIX[row.series] ?? ''}${model}`;
}

/** Marka değeri → seri adı → modeller. Seriler `labels` içindeki adlarımızla eşlenir. */
export function turkeyModels(folder, brands, seriesOf) {
  const file = join(folder, TURKEY_FILE);
  if (!existsSync(file)) throw new Error(`Türkiye seri ağacı yok: ${file} (fetch.mjs indirir)`);
  const result = {};
  const unknown = new Set();
  for (const row of JSON.parse(readFileSync(file, 'utf8')).rows) {
    const mapped = SERIES[row.brand]?.[row.series];
    const model = modelOf(row);
    if (mapped === null || !model) continue;
    const brand = brands.find(
      (b) => b.value === BRANDS[row.brand] || modelKey(b.label) === modelKey(row.brand),
    );
    const name = modelKey((mapped ?? row.series).replace(/ Serisi$/, ''));
    const bare = (label) => modelKey(label.replace(/ Series$|-Class$/, ''));
    const series = brand && seriesOf(brand).find((label) => bare(label) === name);
    if (!series) {
      unknown.add(`${row.brand} ${row.series}`);
      continue;
    }
    ((result[brand.value] ??= {})[series] ??= new Set()).add(model);
  }
  if (unknown.size > 0) throw new Error(`Türkiye serileri eşlenmedi: ${[...unknown].join(', ')}`);
  return result;
}
