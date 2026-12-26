/**
 * Araç kaydındaki bir öbekten (ad, motor hacmi, yıl, yakıt, güç) model adı: çoğu markada motor
 * (`1.5 dCi`), adında motor kodu olan markalarda o kod (`320d xDrive`, `C 200 CDI`).
 */

/** Yuvarlamayla değil, satıştaki adıyla anılan motorlar (cc → litre). */
const NAMED_CC = { 1149: 1.2, 1171: 1.2, 1248: 1.3, 1247: 1.3, 1251: 1.3, 1149.5: 1.2 };
const litres = (cc) => (NAMED_CC[cc] ?? Math.round(cc / 100) / 10).toFixed(1);

const VAG = new Set(['audi', 'cupra', 'seat', 'skoda', 'volkswagen']);
const PSA = new Set(['citroen', 'ds', 'peugeot']);
const FIAT = new Set(['abarth', 'alfa-romeo', 'fiat', 'lancia']);
const KOREAN = new Set(['genesis', 'hyundai', 'kia']);

/** `petrol`, `diesel`, `hybrid`, `cng`, `ev` ya da `hydrogen`; bilinmiyorsa null. */
export function fuelOf(fuels) {
  const has = (name) => fuels.some((f) => f === name);
  if (has('Waterstof')) return 'hydrogen';
  const electric = has('Elektriciteit');
  if (electric && (has('Benzine') || has('Diesel'))) return 'hybrid';
  if (electric) return 'ev';
  if (has('Diesel')) return 'diesel';
  if (has('Benzine')) return has('CNG') ? 'cng' : 'petrol';
  if (has('CNG')) return 'cng';
  return has('LPG') ? 'petrol' : null;
}

function dieselName(brand, cc, year, kw) {
  if (VAG.has(brand)) {
    if (year < 1991) return 'D';
    return kw > 0 && kw <= (cc > 1950 ? 55 : 50) && year < 2010 && cc >= 1700 ? 'SDI' : 'TDI';
  }
  if (PSA.has(brand)) return year >= 2014 ? 'BlueHDi' : year >= 1999 ? 'HDi' : 'D';
  if (FIAT.has(brand)) {
    if (year >= 2003) return brand === 'alfa-romeo' ? 'JTDM' : 'Multijet';
    return year >= 1997 ? 'JTD' : 'TD';
  }
  if (KOREAN.has(brand)) return year >= 2001 ? 'CRDi' : 'D';
  const eras = {
    renault: [2000, 'dCi', 'D'],
    dacia: [2000, 'dCi', 'D'],
    nissan: [2003, 'dCi', 'D'],
    opel: [2003, 'CDTI', 'DTI'],
    toyota: [2001, 'D-4D', 'D'],
    lexus: [2001, 'D-4D', 'D'],
    honda: [2008, 'i-DTEC', 'CTDi'],
    mazda: [2012, 'Skyactiv-D', 'CD'],
    mitsubishi: [2000, 'DI-D', 'TD'],
    suzuki: [2001, 'DDiS', 'D'],
    subaru: [2008, 'D', 'D'],
    jeep: [2014, 'Multijet', 'CRD'],
    chrysler: [1999, 'CRD', 'TD'],
    dodge: [1999, 'CRD', 'TD'],
    chevrolet: [2006, 'VCDi', 'D'],
    ssangyong: [2005, 'e-XDi', 'Xdi'],
    kgm: [2005, 'e-XDi', 'Xdi'],
  };
  if (brand === 'ford') {
    if (cc === 1499 && year >= 2017) return 'EcoBlue';
    if (cc >= 1990 && cc <= 1999 && year >= 2018) return 'EcoBlue';
    return year >= 2001 ? 'TDCi' : 'TD';
  }
  const era = eras[brand];
  return era ? (year >= era[0] ? era[1] : era[2]) : 'D';
}

/** Turbo benzinli: litre başına güç eşiği (küçük motorlarda daha düşük). */
const isTurbo = (cc, kw) => kw / (cc / 1000) >= (cc < 1300 ? 51 : 61);

function petrolName(brand, cc, year, kw) {
  if (!kw || year < 1995 || !isTurbo(cc, kw)) return '';
  if (VAG.has(brand)) {
    if (year < 2005) return 'T';
    return brand === 'audi' ? 'TFSI' : 'TSI';
  }
  if (PSA.has(brand)) return cc === 1199 ? 'PureTech' : year >= 2006 && cc >= 1590 ? 'THP' : '';
  if (FIAT.has(brand)) return cc < 1000 || cc === 1332 ? 'T' : cc < 1400 ? 'T-Jet' : 'T';
  if (KOREAN.has(brand)) return year >= 2011 ? 'T-GDI' : '';
  const names = {
    renault: 'TCe',
    dacia: 'TCe',
    nissan: 'DIG-T',
    opel: 'Turbo',
    chevrolet: 'T',
    ford: year >= 2009 ? 'EcoBoost' : 'T',
    honda: year >= 2015 ? 'VTEC Turbo' : 'VTEC',
    suzuki: 'Boosterjet',
    mazda: 'Turbo',
    toyota: '',
  };
  if (brand === 'suzuki' && year < 2015) return '';
  return names[brand] ?? 'T';
}

const HYBRID = { renault: 'E-Tech', nissan: 'e-Power', honda: 'e:HEV' };

/** Motor adı: `1.5 dCi`, `1.2`, `1.6 Hybrid`; elektriklide `EV`. */
export function engineLabel(brand, { cc, year, fuel, kw }) {
  if (fuel === 'ev') return 'EV';
  if (fuel === 'hydrogen') return 'Hydrogen';
  if (!cc || cc < 100 || !fuel) return null;
  const size = litres(cc);
  const suffix = {
    diesel: () => dieselName(brand, cc, year, kw),
    petrol: () => petrolName(brand, cc, year, kw),
    cng: () => (VAG.has(brand) ? 'TGI' : 'CNG'),
    hybrid: () => (year >= 2017 ? HYBRID[brand] : null) ?? 'Hybrid',
  }[fuel]();
  return suffix ? `${size} ${suffix}` : size;
}

const lower = (text) => text.toLowerCase();

function bmw(series, name) {
  const text = name.replace(/([XS]) ?DRIVE ?/g, ' $1DRIVE ').replace(/\s+/g, ' ');
  if (/ Series$/.test(series)) {
    const m = text.match(
      /^(M ?)?(\d{3}) ?(I|D|E|XD|XI|TI|TD|TDS|CI|CD|ED|XE|LI|LD|IS|CSI|CSL|LE)?\b(.*)/,
    );
    if (!m) return null;
    const suffix = m[3]
      ? ({
          CI: 'Ci',
          CD: 'Cd',
          LI: 'Li',
          LD: 'Ld',
          LE: 'Le',
          CSI: 'CSi',
          CSL: 'CSL',
          XI: 'xi',
          XD: 'xd',
          XE: 'xe',
        }[m[3]] ?? lower(m[3]))
      : '';
    const body = m[4].match(/ACTIVE TOURER|GRAN TOURER|GRAN COUPE|GRAN TURISMO|\bGT\b/)?.[0];
    const names = {
      'ACTIVE TOURER': 'Active Tourer',
      'GRAN TOURER': 'Gran Tourer',
      'GRAN COUPE': 'Gran Coupé',
      'GRAN TURISMO': 'Gran Turismo',
      GT: 'Gran Turismo',
    };
    return [
      `${m[1] ? 'M' : ''}${m[2]}${suffix}`,
      /XDRIVE/.test(m[4]) ? 'xDrive' : null,
      body ? names[body] : null,
    ]
      .filter(Boolean)
      .join(' ');
  }
  const drive = text.match(/ ([XSE])DRIVE (\d{2})(I|D|E)?/);
  if (drive) return `${lower(drive[1])}Drive${drive[2]}${drive[3] ? lower(drive[3]) : ''}`;
  const swapped = text.match(/^\S+ (\d{2})(I|D|E)? ([XSE])DRIVE/);
  if (swapped)
    return `${lower(swapped[3])}Drive${swapped[1]}${swapped[2] ? lower(swapped[2]) : ''}`;
  const m = text.match(/^\S+ M ?(\d{2})(I|D|E)?\b/);
  if (m) return `M${m[1]}${m[2] ? lower(m[2]) : ''}`;
  const old = text.match(/^(?:X\d|Z\d) (\d\.\d) ?(SD|SI|I|D|IS)?\b/);
  if (old) return `${old[1]}${old[2] ? lower(old[2]) : ''}`;
  if (/COMPETITION/.test(text)) return 'Competition';
  if (/\bCS\b/.test(text)) return 'CS';
  if (/\bCSL\b/.test(text)) return 'CSL';
  return null;
}

function mercedes(series, name) {
  const m = name.match(/^(?:AMG |MAYBACH )?([A-Z]{0,3}) ?-? ?(\d{2,3}) ?(.*)$/);
  if (!m || (!m[1] && !/^\d+$/.test(series))) return null;
  const rest = m[3];
  const engine = rest.match(
    /^(?:.*?\b)?(BLUETEC HYBRID|BLUE ?TEC|CDI|CGI|KOMPRESSOR|TURBO ?-?D(?:IESEL)?|TD|DE|D|E|H|HYBRID)\b/,
  )?.[1];
  const names = {
    BLUETEC: 'BlueTEC',
    'BLUE TEC': 'BlueTEC',
    KOMPRESSOR: 'Kompressor',
    HYBRID: 'Hybrid',
    'BLUETEC HYBRID': 'BlueTEC Hybrid',
    D: 'd',
    E: 'e',
    H: 'h',
    DE: 'de',
    TD: 'TD',
    CDI: 'CDI',
    CGI: 'CGI',
  };
  const label = engine ? (names[engine] ?? 'Turbo D') : null;
  return [
    m[1],
    m[2],
    label,
    /4 ?-?MATIC/.test(rest) ? '4MATIC' : null,
    /AMG/.test(name) && /^(3[25]|4[35]|5[35]|6[35]|73)$/.test(m[2]) ? 'AMG' : null,
  ]
    .filter(Boolean)
    .join(' ');
}

function lexus(series, name) {
  const m = name.match(/^([A-Z]{2}) ?-?(\d{3})(H\+?|T|D|E)?(L)?\b/);
  return m ? `${m[1]} ${m[2]}${m[3] ? lower(m[3]) : ''}${m[4] ?? ''}` : null;
}

function porsche(series, name) {
  const text = name.replace(/\s+/g, ' ');
  const found = text.match(
    /TURBO S E-HYBRID|TURBO S|TURBO|GT[234](?: RS)?|CARRERA 4 ?S|CARRERA 4 ?GTS|CARRERA 4|CARRERA S|CARRERA GTS|CARRERA T|CARRERA(?: RS)?|TARGA 4 ?S|TARGA 4|TARGA|4S E-HYBRID|4 E-HYBRID|S E-HYBRID|E-HYBRID|S HYBRID|4 ?S|GTS|\bSC\b|\bS\b|\b4\b|\bT\b|\bE\b|DIESEL|SPYDER/,
  )?.[0];
  if (!found) return null;
  const words = {
    TURBO: 'Turbo',
    CARRERA: 'Carrera',
    TARGA: 'Targa',
    DIESEL: 'Diesel',
    HYBRID: 'Hybrid',
    'E-HYBRID': 'E-Hybrid',
    SPYDER: 'Spyder',
  };
  return found
    .replace(/4 ?S$/, '4S')
    .replace(/4 ?GTS$/, '4 GTS')
    .split(' ')
    .map((w) => words[w] ?? w)
    .join(' ');
}

const NAMED = { bmw, lexus, 'mercedes-benz': mercedes, porsche };

/** Ad kodundan (varsa), yoksa motordan model adı. */
export function modelLabel(brand, series, name, engine) {
  if (NAMED[brand]) {
    const label = NAMED[brand](series, name);
    if (label) return label;
    // Kod taşımayan eski kayıtlar ("3ER REIHE"): modelleri `extra.mjs`'te elle yazılı.
    if (brand === 'bmw' || brand === 'lexus') return engine.fuel === 'ev' ? 'EV' : null;
  }
  return engineLabel(brand, engine);
}
