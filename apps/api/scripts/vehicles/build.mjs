/**
 * İndirilen araç kaydından başlangıç kataloğunu üretir: `prisma/data/vehicles.json`.
 *
 * Kullanım: node scripts/vehicles/build.mjs <fetch klasörü> [--report]
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BRANDS } from './brands.mjs';
import { EXTRA_MODELS } from './extra.mjs';
import { fuelOf, modelLabel } from './models.mjs';
import { SERIES } from './series.mjs';
import { modelKey, turkeyModels } from './turkey.mjs';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '../../prisma/data/vehicles.json');
/** Model, serisindeki araçların en az bu payı ve sayısıysa listeye girer (hatalı kayıtlar elenir). */
const MIN_SHARE = 0.002;
const MIN_COUNT = 5;

const input = process.argv[2];
if (!input) throw new Error('fetch.mjs çıktısının klasörü verilmedi');
const report = process.argv.includes('--report');

const plain = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const slug = (text) =>
  plain(text)
    .replace(/ı/g, 'i')
    .toLowerCase()
    .replace(/\+/g, '-plus-')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** Ad: büyük harf, işaretsiz, marka adı ve emisyon ekleri atılmış. */
function clean(name, brand) {
  // Emisyon eki ("CLIO U9") adın içindedir; başta gelen "S6" Audi'nin serisidir.
  let text = plain(name)
    .toUpperCase()
    .replace(/[()*]/g, ' ')
    .replace(/ (U9|E2|S6|K6)\b/g, ' ');
  text = text.replace(/\s+/g, ' ').trim();
  const prefixes = [...(brand.rdw ?? []), plain(brand.label).toUpperCase()];
  const prefix = prefixes
    .sort((a, b) => b.length - a.length)
    .find((candidate) => text.startsWith(`${candidate} `));
  return (prefix ? text.slice(prefix.length + 1) : text).replace(/^[-,. ]+/, '').trim();
}

function match(brand, name) {
  let best = null;
  for (const series of SERIES[brand.value]) {
    const found = name.match(series.pattern);
    if (found && (!best || found[0].length > best.length))
      best = { series, length: found[0].length };
  }
  return best?.series ?? null;
}

const TURKEY = turkeyModels(input, BRANDS, (brand) => SERIES[brand.value].map((s) => s.label));
const natural = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
let total = 0;
let matched = 0;
const brands = BRANDS.map((brand) => {
  const counts = new Map(SERIES[brand.value].map((s) => [s.label, { n: 0, models: new Map() }]));
  for (const kind of ['car', 'van']) {
    const file = join(input, `${brand.value}.${kind}.json`);
    if (!existsSync(file)) continue;
    for (const row of JSON.parse(readFileSync(file, 'utf8'))) {
      const name = clean(row.name, brand);
      const series = match(brand, name);
      if (kind === 'car') {
        total += row.n;
        if (series) matched += row.n;
      }
      if (!series) continue;
      const entry = counts.get(series.label);
      entry.n += row.n;
      for (const sample of row.samples) {
        const label = modelLabel(brand.value, series.label, name, {
          cc: row.cc,
          year: row.year,
          fuel: fuelOf(sample.fuels),
          kw: sample.kw,
        });
        if (label)
          entry.models.set(label, (entry.models.get(label) ?? 0) + row.n / row.samples.length);
      }
    }
  }
  const series = SERIES[brand.value].map(({ label }) => {
    const { n, models } = counts.get(label);
    const kept = [...models]
      .filter(([, count]) => count >= Math.max(MIN_COUNT, n * MIN_SHARE))
      .map(([model]) => model);
    const extra = EXTRA_MODELS[brand.value]?.[label] ?? [];
    // Türkiye adı bizdekiyle yalnızca yazımda ayrılıyorsa bizdeki kalır.
    const known = new Set([...extra, ...kept].map(modelKey));
    const turkey = [...(TURKEY[brand.value]?.[label] ?? [])].filter((m) => !known.has(modelKey(m)));
    const names = new Map([...extra, ...kept, ...turkey].map((model) => [slug(model), model]));
    names.delete('');
    return {
      value: `${brand.value}-${slug(label)}`,
      label,
      models: [...names.values()].sort(natural.compare),
    };
  });
  return {
    value: brand.value,
    label: brand.label,
    series: series.sort((a, b) => natural.compare(a.label, b.label)),
  };
});

for (const [brand, models] of Object.entries(EXTRA_MODELS))
  for (const label of Object.keys(models))
    if (!SERIES[brand]?.some((s) => s.label === label))
      throw new Error(`Seri yok: ${brand} ${label}`);

for (const { value, series } of brands)
  if (new Set(series.map((s) => s.value)).size !== series.length)
    throw new Error(`Aynı adlı seri iki kez: ${value}`);

const share = (100 * matched) / total;
if (share < 99) throw new Error(`Kapsam düştü: %${share.toFixed(2)}`);
// Seri başına bir satır: listedeki değişiklik diff'te okunur.
const lines = brands.map(({ series: list, ...brand }) => {
  const head = JSON.stringify(brand).slice(0, -1);
  return `${head},"series":[\n${list.map((s) => `  ${JSON.stringify(s)}`).join(',\n')}\n]}`;
});
writeFileSync(OUT, `[\n${lines.join(',\n')}\n]\n`);
const allSeries = brands.flatMap((b) => b.series);
console.log(
  `${brands.length} marka, ${allSeries.length} seri, ${allSeries.reduce((n, s) => n + s.models.length, 0)} model; kayıttaki otomobillerin %${share.toFixed(2)}'i bir seride`,
);
if (report)
  for (const brand of brands)
    for (const s of brand.series)
      console.log(`${brand.value} | ${s.label}: ${s.models.join(', ')}`);
