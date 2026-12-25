/**
 * Araç adlarını Hollanda araç kaydından (RDW Open Data, CC0 / kamu malı) indirir. Yalnızca
 * toplu sayımlar kullanılır: ticari ad × motor hacmi × yıl. Yakıt ve güç, her öbekten en çok iki
 * örnek araçtan okunur; plakalar yalnızca bu sorguda kullanılır, çıktıya yazılmaz.
 *
 * Kullanım: node scripts/vehicles/fetch.mjs <klasör>
 */
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BRANDS } from './brands.mjs';
import { TURKEY_FILE, TURKEY_URL } from './turkey.mjs';

const VEHICLES = 'https://opendata.rdw.nl/resource/m9d7-ebf2.json';
const FUELS = 'https://opendata.rdw.nl/resource/8ys7-d773.json';
const KINDS = { car: 'Personenauto', van: 'Bedrijfsauto' };
const PARALLEL = 6;
const PLATES_PER_QUERY = 400;

const out = process.argv[2];
if (!out) throw new Error('Çıktı klasörü verilmedi');
mkdirSync(out, { recursive: true });
// Yarıda kalan indirme kaldığı yerden sürer; var olan dosyanın üzerine yazılmaz (`wx`).
const done = new Set(readdirSync(out));
const save = (name, text) => writeFileSync(join(out, name), text, { flag: 'wx' });

async function query(url, params) {
  const target = `${url}?${new URLSearchParams(params)}`;
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetch(target, { signal: AbortSignal.timeout(120_000) });
      if (response.ok) return await response.json();
      throw new Error(`HTTP ${response.status}`);
    } catch (error) {
      if (attempt === 4) throw error;
      await new Promise((resolve) => setTimeout(resolve, attempt * 2_000));
    }
  }
}

const quote = (text) => `'${text.replaceAll("'", "''")}'`;

async function fuelsOf(plates) {
  const found = new Map();
  for (let i = 0; i < plates.length; i += PLATES_PER_QUERY) {
    const rows = await query(FUELS, {
      $select: 'kenteken,brandstof_omschrijving,nettomaximumvermogen,netto_max_vermogen_elektrisch',
      $where: `kenteken in(${plates
        .slice(i, i + PLATES_PER_QUERY)
        .map(quote)
        .join(',')})`,
      $limit: 5_000,
    });
    for (const row of rows) found.set(row.kenteken, [...(found.get(row.kenteken) ?? []), row]);
  }
  return found;
}

const sample = (rows) =>
  rows && {
    fuels: rows.map((r) => r.brandstof_omschrijving).sort(),
    kw: Math.max(
      0,
      ...rows.map((r) => Number(r.nettomaximumvermogen ?? r.netto_max_vermogen_elektrisch ?? 0)),
    ),
  };

async function fetchBrand(brand, kind) {
  const file = `${brand.value}.${kind}.json`;
  if (done.has(file) || brand.rdw?.length === 0) return;
  const names = brand.rdw ?? [brand.label.toUpperCase()];
  const rows = await query(VEHICLES, {
    $select:
      'handelsbenaming as name,cilinderinhoud as cc,date_extract_y(datum_eerste_toelating_dt) as year,count(*) as n,min(kenteken) as a,max(kenteken) as b',
    $where: `voertuigsoort='${KINDS[kind]}' and merk in(${names.map(quote).join(',')})`,
    $group: 'name,cc,year',
    $order: 'n desc',
    $limit: 50_000,
  });
  const plates = [...new Set(rows.filter((r) => Number(r.n) >= 3).flatMap((r) => [r.a, r.b]))];
  const fuels = await fuelsOf(plates);
  const result = rows.map((r) => ({
    name: r.name ?? '',
    cc: Number(r.cc ?? 0),
    year: Number(r.year),
    n: Number(r.n),
    samples: [r.a, r.b].map((p) => sample(fuels.get(p))).filter(Boolean),
  }));
  save(file, JSON.stringify(result));
  console.log(`${brand.value} ${kind}: ${rows.length} öbek`);
}

if (!done.has(TURKEY_FILE)) {
  const response = await fetch(TURKEY_URL);
  if (!response.ok) throw new Error(`Türkiye seri ağacı: ${response.status}`);
  // Bozuk ya da yarım inen dosya kaydedilmez: ayrıştırılamazsa burada durur.
  save(TURKEY_FILE, JSON.stringify(await response.json()));
}

const jobs = BRANDS.flatMap((brand) => Object.keys(KINDS).map((kind) => [brand, kind]));
let failed = 0;
await Promise.all(
  Array.from({ length: PARALLEL }, async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      try {
        await fetchBrand(...job);
      } catch (error) {
        failed += 1;
        console.error(`${job[0].value} ${job[1]}: ${error.message}`);
      }
    }
  }),
);
if (failed > 0) process.exitCode = 1;
