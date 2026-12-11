import type { PhishingConfig } from '@argus/config';
import {
  displayDomain,
  isOfficialHost,
  registrableDomain,
  splitDomain,
  subdomainPart,
  toAscii,
} from './domain-names.js';

/**
 * Taklit alan adı üretimi ve benzerlik (Faz 7f, ADR-0049). Saf fonksiyonlar: DNS ve sertifika
 * kaydı sorguları `PhishingScanService` içinde.
 */

/** Görsel olarak karıştırılan ASCII değişimleri (yazım hatası taklidi). */
const ASCII_LOOKALIKES: Readonly<Record<string, readonly string[]>> = {
  a: ['4'],
  b: ['6'],
  e: ['3'],
  g: ['q', '9'],
  i: ['1', 'l'],
  l: ['1', 'i'],
  m: ['rn', 'nn'],
  o: ['0'],
  s: ['5'],
  t: ['7'],
  u: ['v'],
  w: ['vv'],
  z: ['2'],
};

/** Latin harfle aynı görünen Kiril harfler (IDN taklidi). */
const CYRILLIC_LOOKALIKES: Readonly<Record<string, string>> = {
  a: 'а',
  c: 'с',
  e: 'е',
  h: 'һ',
  i: 'і',
  j: 'ј',
  o: 'о',
  p: 'р',
  s: 'ѕ',
  x: 'х',
  y: 'у',
};

/** İskelet: karıştırılan harfler tek biçime indirilir ("аrqu5" → "argus"). */
const SKELETON_MAP: Readonly<Record<string, string>> = {
  ...Object.fromEntries(Object.entries(CYRILLIC_LOOKALIKES).map(([latin, cyr]) => [cyr, latin])),
  к: 'k',
  м: 'm',
  т: 't',
  в: 'b',
  н: 'h',
  г: 'r',
  ı: 'l',
  i: 'l',
  '1': 'l',
  '0': 'o',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '6': 'b',
  '7': 't',
  '9': 'g',
  q: 'g',
  '2': 'z',
};

/** Karşılaştırma iskeleti: Unicode, aksansız, karıştırılan harfler tekleştirilmiş, tiresiz. */
export function skeleton(value: string): string {
  const unicode = displayDomain(value).toLowerCase();
  const mapped = [...unicode].map((ch) => SKELETON_MAP[ch] ?? ch).join('');
  return mapped
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/rn/g, 'm')
    .replace(/vv/g, 'w')
    .replace(/v/g, 'u')
    .replace(/[^a-z0-9.]/g, '');
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(
        previous[j]! + 1,
        current[j - 1]! + 1,
        previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[b.length]!;
}

/** Yazım hatası taklitleri: harf düşürme, tekrar, yer değiştirme, benzer harf, tire. */
function typoLabels(label: string): string[] {
  const out = new Set<string>();
  for (let i = 0; i < label.length; i++) {
    const ch = label[i]!;
    const head = label.slice(0, i);
    const tail = label.slice(i + 1);
    if (label.length > 3) out.add(head + tail);
    out.add(head + ch + ch + tail);
    if (i < label.length - 1) out.add(head + label[i + 1]! + ch + label.slice(i + 2));
    for (const swap of ASCII_LOOKALIKES[ch] ?? []) out.add(head + swap + tail);
    if (i > 0) out.add(`${head}-${ch}${tail}`);
  }
  out.delete(label);
  return [...out].filter((l) => /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(l));
}

/** Kiril harfli IDN taklitleri: her seferinde tek harf değişir (punycode). */
function idnLabels(label: string, suffix: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < label.length; i++) {
    const cyr = CYRILLIC_LOOKALIKES[label[i]!];
    if (!cyr) continue;
    const ascii = toAscii(`${label.slice(0, i)}${cyr}${label.slice(i + 1)}.${suffix}`);
    if (ascii) out.push(ascii);
  }
  return out;
}

/**
 * Resmî alan adının taklit adayları, öncelik sırasıyla: uzantı değişimi, anahtar sözcüklü
 * birleşimler, yazım hataları, IDN. Resmî alan adları çıkarılır; en fazla `maxCandidates`.
 */
export function permutations(
  official: string,
  config: Pick<PhishingConfig, 'keywords' | 'tlds' | 'maxCandidates'>,
  allOfficial: readonly string[] = [official],
): string[] {
  const { label, suffix } = splitDomain(official);
  const tlds = [...new Set([suffix, ...config.tlds])];
  const out = new Set<string>();
  for (const tld of tlds) out.add(`${label}.${tld}`);
  out.add(`${label}-${suffix.replace(/\./g, '-')}.com`);
  for (const keyword of config.keywords) {
    for (const combined of [
      `${label}-${keyword}`,
      `${label}${keyword}`,
      `${keyword}-${label}`,
      `${keyword}${label}`,
    ]) {
      for (const tld of tlds) out.add(`${combined}.${tld}`);
    }
  }
  for (const typo of typoLabels(label)) {
    out.add(`${typo}.${suffix}`);
    if (suffix !== 'com') out.add(`${typo}.com`);
  }
  for (const idn of idnLabels(label, suffix)) out.add(idn);
  return [...out].filter((d) => !isOfficialHost(d, allOfficial)).slice(0, config.maxCandidates);
}

/**
 * Host bir resmî alan adını taklit ediyor mu; ediyorsa o resmî alan adı. Ölçüt:
 * - alt alan adında resmî alan adı ("argus.com.tr.guvenli.xyz");
 * - kayıtlı etiketin iskeleti markaya 1 (8+ harfte 2) düzenleme uzaklığında ("arqus", "аrgus");
 * - marka adı geçiyor ve yanında anahtar sözcük var ("argus-odeme") ya da harfler taklit
 *   ("4rgus-shop"). Yalnızca marka adını içeren ("argusmedia") taklit sayılmaz: başka şirket.
 * Birden çok resmî alan adı eşleşirse uzantısı aynı olan ("argus-plashtane.bg" → "argus.bg"),
 * yoksa listede önce geleni döner.
 */
export function lookalikeOf(
  host: string,
  official: readonly string[],
  keywords: readonly string[],
): string | null {
  if (isOfficialHost(host, official)) return null;
  const matches = official.filter((domain) => imitates(host, domain, keywords));
  const suffix = splitDomain(host).suffix;
  return matches.find((domain) => splitDomain(domain).suffix === suffix) ?? matches[0] ?? null;
}

function imitates(host: string, domain: string, keywords: readonly string[]): boolean {
  const sub = subdomainPart(host);
  const label = splitDomain(registrableDomain(host)).label;
  const labelSkeleton = skeleton(label);
  if (sub === domain || sub.endsWith(`.${domain}`) || sub.startsWith(`${domain}.`)) return true;
  const brand = splitDomain(domain).label;
  const brandSkeleton = skeleton(brand);
  if (brandSkeleton.length < 4) return false;
  const limit = brandSkeleton.length >= 8 ? 2 : 1;
  if (levenshtein(labelSkeleton, brandSkeleton) <= limit) return true;
  const name = sub ? `${sub}.${label}` : label;
  const whole = skeleton(name);
  if (!whole.includes(brandSkeleton)) return false;
  const disguised = !name.includes(brand);
  return disguised || keywords.some((k) => whole.replace(brandSkeleton, '').includes(skeleton(k)));
}
