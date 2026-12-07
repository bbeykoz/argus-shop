// Adres ağacı verisini üretir: prisma/data/places-tr.csv ve places-bg.csv (ADR-0012).
//
//   node scripts/places/build-places.mjs [--cache <klasör>]
//
// Kaynaklar:
//   - TR il ve ilçe: Wikidata (CC0). Kayıtlar dağınık olduğu için aşağıdaki düzeltme kuralları
//     uygulanır ve sonuç resmî ilçe sayılarıyla (il başına) doğrulanır. Tutmazsa dosya yazılmaz.
//   - BG област ve община: NSI EKATTE arşivi (resmî kodlar). Населено място: Wikidata (CC0),
//     güncel EKATTE kodu ve bağlı olduğu община koduyla; her община NSI listesinde olmalı.
// Sonuç depoya eklenir; uygulama çalışırken ağa çıkmaz. Veri değişince betik yeniden çalıştırılır.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { transliterateBg } from '@argus/i18n';

const here = dirname(fileURLToPath(import.meta.url));
const OUT = join(here, '../../prisma/data');
const args = process.argv.slice(2);
const cacheDir = args.includes('--cache') ? args[args.indexOf('--cache') + 1] : undefined;
const UA = 'argus-places-build/1.0 (open data import)';

async function cached(name, load) {
  const file = cacheDir ? join(cacheDir, name) : undefined;
  if (file && existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  const data = await load();
  if (file) {
    mkdirSync(cacheDir, { recursive: true });
    writeFileSync(file, JSON.stringify(data));
  }
  return data;
}

async function sparql(name, query) {
  return cached(name, async () => {
    const url = `https://query.wikidata.org/sparql?query=${encodeURIComponent(query)}`;
    // Sorgu servisi yoğunken 429/5xx döner: artan beklemeyle yeniden dene.
    for (let attempt = 1; ; attempt += 1) {
      const res = await fetch(url, {
        headers: { Accept: 'application/sparql-results+json', 'User-Agent': UA },
      });
      if (res.ok) return (await res.json()).results.bindings;
      if (attempt === 5 || (res.status !== 429 && res.status < 500)) {
        throw new Error(`Wikidata ${res.status}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 5000 * 2 ** attempt));
    }
  });
}

const value = (row, key) => row[key]?.value;
const point = (wkt) => {
  const m = /Point\(([-\d.]+) ([-\d.]+)\)/.exec(wkt ?? '');
  return m ? { lat: Number(m[2]).toFixed(4), lng: Number(m[1]).toFixed(4) } : { lat: '', lng: '' };
};

const latin = transliterateBg;

// --- TR -----------------------------------------------------------------------------------
const METROPOLITAN = new Set(
  'Adana Ankara Antalya Aydın Balıkesir Bursa Denizli Diyarbakır Erzurum Eskişehir Gaziantep Hatay İstanbul İzmir Kahramanmaraş Kayseri Kocaeli Konya Malatya Manisa Mardin Mersin Muğla Ordu Sakarya Samsun Şanlıurfa Tekirdağ Trabzon Van'.split(
    ' ',
  ),
);

/**
 * Resmî plaka kodları (01–81, sırayla). Wikidata'daki plaka değeri bazı illerde hatalı
 * (ör. Konya ve Uşak) olduğundan kod buradan alınır; Wikidata yalnızca ad ve koordinat verir.
 */
const PLATES = (
  'Adana Adıyaman Afyonkarahisar Ağrı Amasya Ankara Antalya Artvin Aydın Balıkesir Bilecik Bingöl ' +
  'Bitlis Bolu Burdur Bursa Çanakkale Çankırı Çorum Denizli Diyarbakır Edirne Elazığ Erzincan ' +
  'Erzurum Eskişehir Gaziantep Giresun Gümüşhane Hakkari Hatay Isparta Mersin İstanbul İzmir Kars ' +
  'Kastamonu Kayseri Kırklareli Kırşehir Kocaeli Konya Kütahya Malatya Manisa Kahramanmaraş Mardin ' +
  'Muğla Muş Nevşehir Niğde Ordu Rize Sakarya Samsun Siirt Sinop Sivas Tekirdağ Tokat Trabzon ' +
  'Tunceli Şanlıurfa Uşak Van Yozgat Zonguldak Aksaray Bayburt Karaman Kırıkkale Batman Şırnak ' +
  'Bartın Ardahan Iğdır Yalova Karabük Kilis Osmaniye Düzce'
).split(' ');

/** Resmî ilçe sayıları (973). Wikidata'dan çıkan liste bununla birebir tutmalı. */
const EXPECTED = {
  Adana: 15,
  Adıyaman: 9,
  Afyonkarahisar: 18,
  Ağrı: 8,
  Aksaray: 8,
  Amasya: 7,
  Ankara: 25,
  Antalya: 19,
  Ardahan: 6,
  Artvin: 9,
  Aydın: 17,
  Balıkesir: 20,
  Bartın: 4,
  Batman: 6,
  Bayburt: 3,
  Bilecik: 8,
  Bingöl: 8,
  Bitlis: 7,
  Bolu: 9,
  Burdur: 11,
  Bursa: 17,
  Çanakkale: 12,
  Çankırı: 12,
  Çorum: 14,
  Denizli: 19,
  Diyarbakır: 17,
  Düzce: 8,
  Edirne: 9,
  Elazığ: 11,
  Erzincan: 9,
  Erzurum: 20,
  Eskişehir: 14,
  Gaziantep: 9,
  Giresun: 16,
  Gümüşhane: 6,
  Hakkari: 5,
  Hatay: 15,
  Iğdır: 4,
  Isparta: 13,
  İstanbul: 39,
  İzmir: 30,
  Kahramanmaraş: 11,
  Karabük: 6,
  Karaman: 6,
  Kars: 8,
  Kastamonu: 20,
  Kayseri: 16,
  Kilis: 4,
  Kırıkkale: 9,
  Kırklareli: 8,
  Kırşehir: 7,
  Kocaeli: 12,
  Konya: 31,
  Kütahya: 13,
  Malatya: 13,
  Manisa: 17,
  Mardin: 10,
  Mersin: 13,
  Muğla: 13,
  Muş: 6,
  Nevşehir: 8,
  Niğde: 6,
  Ordu: 19,
  Osmaniye: 7,
  Rize: 12,
  Sakarya: 16,
  Samsun: 17,
  Siirt: 7,
  Sinop: 9,
  Sivas: 17,
  Şanlıurfa: 13,
  Şırnak: 7,
  Tekirdağ: 11,
  Tokat: 12,
  Trabzon: 18,
  Tunceli: 8,
  Uşak: 6,
  Van: 13,
  Yalova: 6,
  Yozgat: 14,
  Zonguldak: 8,
};

/** Wikidata'daki köy, mahalle, mükerrer veya eski kayıtlar (il → ad). */
const DROP = {
  Adıyaman: ['Aralık'],
  Ağrı: ["Diyadin'in"],
  Denizli: ['Güney Bölgesi'],
  Erzurum: ['Yakutiye Çeşmeleri', 'Ilıca'],
  Konya: ['Selçuklular', 'Yeniceoba'],
  Samsun: ['Ondokuzmayıs'],
  Siirt: ["Tillo'nun", "Şirvan'ın"],
  Tekirdağ: ['Marmara Ereğlisi'],
  Tunceli: ['Burmageçit'],
  Van: ['Tuşpa'],
};
const RENAME = {
  Adıyaman: { Kâhta: 'Kahta' },
  Ankara: { Kazan: 'Kahramankazan' },
  Zonguldak: { 'Karadeniz Ereğli': 'Ereğli' },
};
/** Wikidata'da ilçe olarak bağlanmamış resmî ilçeler. */
const ADD = { Tekirdağ: ['Muratlı'] };

const fold = (s) => s.toLocaleLowerCase('tr').normalize('NFKD').replace(/\p{M}/gu, '');
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function districtName(raw, province) {
  // Ekler iç içe olabilir ("Edremit (Balıkesir) ilçesi"): değişiklik kalmayana kadar arındır.
  let name = raw.normalize('NFC');
  for (let previous = ''; previous !== name;) {
    previous = name;
    name = name
      .replace(/\s*\([^)]*\)\s*$/u, '')
      .replace(new RegExp(`,\\s*${escapeRe(province)}$`, 'u'), '')
      .replace(/\s+(ilçesi|İlçesi)\s*$/u, '')
      .trim();
  }
  name = RENAME[province]?.[name] ?? name;
  if (fold(name) === fold(province) || name === 'Merkez') {
    // Büyükşehirlerde merkez ilçe yoktur; diğer illerde merkez ilçe "Merkez" adını taşır.
    return METROPOLITAN.has(province) ? undefined : 'Merkez';
  }
  return DROP[province]?.includes(name) ? undefined : name;
}

async function buildTr() {
  const provinces = await sparql(
    'tr-provinces.json',
    `SELECT ?p ?name ?c WHERE { ?p wdt:P14358 [] .
       ?p rdfs:label ?name FILTER(lang(?name)="tr") OPTIONAL { ?p wdt:P625 ?c } }`,
  );
  // İki yoldan gelen adaylar birleştirilir: ilin "içerdiği birimler" ve "ilçe" sınıfındaki kayıtlar.
  const tail = `FILTER NOT EXISTS { ?d wdt:P576 [] }
       OPTIONAL { ?d rdfs:label ?name FILTER(lang(?name)="tr") } OPTIONAL { ?d wdt:P625 ?c } }`;
  const districts = [
    ...(await sparql(
      'tr-districts-contains.json',
      `SELECT ?p ?d ?name ?c WHERE { ?p wdt:P14358 [] . ?p p:P150 ?st . ?st ps:P150 ?d .
         FILTER NOT EXISTS { ?st pq:P582 [] } ${tail}`,
    )),
    ...(await sparql(
      'tr-districts-class.json',
      `SELECT ?p ?d ?name ?c WHERE { ?d wdt:P31 wd:Q1147395 . ?d p:P131 ?st . ?st ps:P131 ?p .
         FILTER NOT EXISTS { ?st pq:P582 [] } ?p wdt:P14358 [] . ${tail}`,
    )),
  ].filter((row) => value(row, 'name'));
  const byUri = new Map();
  for (const row of provinces) {
    const name = value(row, 'name').replace('Hakkâri', 'Hakkari');
    const index = PLATES.indexOf(name);
    if (index === -1) throw new Error(`Plaka listesinde olmayan il: ${name}`);
    const plate = String(index + 1).padStart(2, '0');
    byUri.set(value(row, 'p'), { plate, name, ...point(value(row, 'c')) });
  }
  const plates = new Set([...byUri.values()].map((p) => p.plate));
  if (byUri.size !== 81 || plates.size !== 81) {
    throw new Error(`İl sayısı ${byUri.size}, farklı plaka ${plates.size}; ikisi de 81 olmalı`);
  }

  const list = new Map(); // il adı → Map(ilçe adı → koordinat)
  for (const p of byUri.values()) list.set(p.name, new Map());
  for (const row of districts) {
    const province = byUri.get(value(row, 'p'));
    const name = districtName(value(row, 'name'), province.name);
    if (!name || name.includes('yineleme')) continue;
    const coords = point(value(row, 'c'));
    const existing = list.get(province.name).get(name);
    if (!existing || (!existing.lat && coords.lat)) list.get(province.name).set(name, coords);
  }
  for (const [province, names] of Object.entries(ADD)) {
    for (const name of names) list.get(province).set(name, { lat: '', lng: '' });
  }

  const errors = [];
  let total = 0;
  for (const [province, names] of list) {
    total += names.size;
    if (EXPECTED[province] !== names.size) {
      errors.push(
        `${province}: ${names.size} (beklenen ${EXPECTED[province]}) ${[...names.keys()].join(', ')}`,
      );
    }
  }
  if (errors.length > 0 || total !== 973) {
    throw new Error(`TR ilçe listesi tutmadı (${total}):\n${errors.join('\n')}`);
  }

  const rows = [];
  for (const p of [...byUri.values()].sort((a, b) => a.plate.localeCompare(b.plate))) {
    rows.push([p.plate, '', 1, p.name, p.name, p.lat, p.lng]);
    const names = [...list.get(p.name).entries()].sort(([a], [b]) => a.localeCompare(b, 'tr'));
    for (const [name, c] of names) {
      // İlçe kodu: plaka + ad (ör. 34-kadikoy). Koordinat yoksa ilinki.
      const slug = fold(name)
        .replace(/ı/g, 'i')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      rows.push([`${p.plate}-${slug}`, p.plate, 2, name, name, c.lat || p.lat, c.lng || p.lng]);
    }
  }
  return rows;
}

// --- BG -----------------------------------------------------------------------------------
async function nsi() {
  return cached('nsi-ekatte.json', async () => {
    const res = await fetch(
      'https://www.nsi.bg/nrnm/index.php/ekatte/zip/download?files_type=json',
      {
        headers: { 'User-Agent': UA },
      },
    );
    if (!res.ok) throw new Error(`NSI ${res.status}`);
    const dir = mkdtempSync(join(tmpdir(), 'ekatte-'));
    writeFileSync(join(dir, 'ekatte.zip'), Buffer.from(await res.arrayBuffer()));
    execFileSync('unzip', ['-q', '-o', join(dir, 'ekatte.zip'), '-d', dir]);
    const read = (f) => JSON.parse(readFileSync(join(dir, f), 'utf8').replace(/^\uFEFF/, ''));
    return { obl: read('ek_obl.json'), obst: read('ek_obst.json') };
  });
}

async function buildBg() {
  const { obl, obst } = await nsi();
  const oblasts = obl.filter((o) => o.oblast);
  const municipalities = obst.filter((o) => o.obshtina);
  if (oblasts.length !== 28 || municipalities.length !== 265) {
    throw new Error(`NSI: ${oblasts.length} област, ${municipalities.length} община`);
  }
  const coords = await sparql(
    'bg-admin-coords.json',
    `SELECT ?code ?c WHERE { { ?x wdt:P31 wd:Q1906268 } UNION { ?x wdt:P31 wd:Q209824 }
       ?x wdt:P3990 ?code ; wdt:P625 ?c . FILTER NOT EXISTS { ?x wdt:P576 [] } }`,
  );
  const at = new Map(coords.map((r) => [value(r, 'code'), point(value(r, 'c'))]));
  const settlements = await sparql(
    'bg-settlements.json',
    `SELECT ?s ?e ?name ?c ?mcode WHERE {
       ?s p:P3990 ?es . ?es ps:P3990 ?e . FILTER NOT EXISTS { ?es pq:P582 [] }
       ?es wikibase:rank ?er . FILTER(?er != wikibase:DeprecatedRank)
       FILTER NOT EXISTS { ?s wdt:P576 [] }
       ?s p:P131 ?ms . ?ms ps:P131 ?m . FILTER NOT EXISTS { ?ms pq:P582 [] }
       ?ms wikibase:rank ?mr . FILTER(?mr != wikibase:DeprecatedRank)
       ?m wdt:P31 wd:Q1906268 ; wdt:P3990 ?mcode .
       ?s rdfs:label ?name FILTER(lang(?name)="bg") OPTIONAL { ?s wdt:P625 ?c } }`,
  );
  const known = new Set(municipalities.map((m) => m.obshtina));
  const places = new Map();
  for (const row of settlements) {
    const ekatte = value(row, 'e');
    if (!/^\d{5}$/.test(ekatte)) continue;
    const municipality = value(row, 'mcode');
    if (!known.has(municipality)) throw new Error(`Bilinmeyen община: ${municipality}`);
    const previous = places.get(ekatte);
    if (previous && previous.municipality !== municipality) {
      throw new Error(`EKATTE ${ekatte} iki общинада`);
    }
    places.set(ekatte, { municipality, name: value(row, 'name'), ...point(value(row, 'c')) });
  }
  const covered = new Set([...places.values()].map((p) => p.municipality));
  const empty = municipalities.filter((m) => !covered.has(m.obshtina));
  if (empty.length > 0)
    throw new Error(`Yerleşimi olmayan община: ${empty.map((m) => m.obshtina)}`);

  // Bölge merkezinin koordinatı (NSI'de bölgenin merkez yerleşim kodu var).
  const center = (ekatte) => places.get(ekatte) ?? { lat: '', lng: '' };
  const rows = [];
  for (const o of oblasts.sort((a, b) => a.oblast.localeCompare(b.oblast))) {
    const c = center(o.ekatte);
    rows.push([o.oblast, '', 1, o.name, latin(o.name), c.lat, c.lng]);
  }
  for (const m of municipalities.sort((a, b) => a.obshtina.localeCompare(b.obshtina))) {
    const c = at.get(m.obshtina)?.lat ? at.get(m.obshtina) : center(m.ekatte);
    rows.push([m.obshtina, m.obshtina.slice(0, 3), 2, m.name, latin(m.name), c.lat, c.lng]);
  }
  const sorted = [...places.entries()].sort(([a], [b]) => a.localeCompare(b));
  for (const [ekatte, p] of sorted) {
    const parent = municipalities.find((m) => m.obshtina === p.municipality);
    const c = p.lat ? p : (at.get(p.municipality) ?? center(parent.ekatte));
    rows.push([ekatte, p.municipality, 3, p.name, latin(p.name), c.lat, c.lng]);
  }
  return rows;
}

function csv(rows) {
  const cell = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const header = ['code', 'parent', 'level', 'name', 'nameLatin', 'lat', 'lng'];
  return [header, ...rows].map((r) => r.map(cell).join(',')).join('\n') + '\n';
}

mkdirSync(OUT, { recursive: true });
const tr = await buildTr();
writeFileSync(join(OUT, 'places-tr.csv'), csv(tr));
console.log(`TR: ${tr.length} kayıt`);
const bg = await buildBg();
writeFileSync(join(OUT, 'places-bg.csv'), csv(bg));
console.log(`BG: ${bg.length} kayıt`);
