import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parse, TYPE, type MessageFormatElement } from '@formatjs/icu-messageformat-parser';

export interface CheckIssue {
  readonly locale: string;
  readonly file: string;
  readonly key?: string;
  readonly message: string;
}

export interface CheckOptions {
  /** locales klasörü */
  readonly dir: string;
  /** Beklenen diller; ilki referans (kaynak) dildir. */
  readonly locales: readonly string[];
  /** Beklenen ad alanı dosyaları (uzantısız). */
  readonly namespaces: readonly string[];
}

type Flat = Map<string, string>;

function flatten(
  value: unknown,
  prefix: string,
  out: Flat,
  issues: CheckIssue[],
  ctx: { locale: string; file: string },
): void {
  if (typeof value === 'string') {
    out.set(prefix, value);
    return;
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    issues.push({ ...ctx, key: prefix, message: 'Değer metin veya nesne olmalı' });
    return;
  }
  for (const [k, v] of Object.entries(value)) {
    flatten(v, prefix ? `${prefix}.${k}` : k, out, issues, ctx);
  }
}

/** Bir ICU mesajındaki argüman adlarını (iç içe plural/select dahil) toplar. */
export function collectArguments(
  elements: readonly MessageFormatElement[],
  out = new Set<string>(),
): Set<string> {
  for (const el of elements) {
    switch (el.type) {
      case TYPE.argument:
      case TYPE.number:
      case TYPE.date:
      case TYPE.time:
        out.add(el.value);
        break;
      case TYPE.plural:
      case TYPE.select:
        out.add(el.value);
        for (const option of Object.values(el.options)) collectArguments(option.value, out);
        break;
      case TYPE.tag:
        out.add(el.value);
        collectArguments(el.children, out);
        break;
      default:
        break;
    }
  }
  return out;
}

function readLocale(
  dir: string,
  locale: string,
  namespaces: readonly string[],
  issues: CheckIssue[],
): Map<string, Flat> {
  const result = new Map<string, Flat>();
  const localeDir = join(dir, locale);
  let files: string[] = [];
  try {
    if (statSync(localeDir).isDirectory()) files = readdirSync(localeDir);
  } catch {
    issues.push({ locale, file: '', message: 'Dil klasörü yok' });
    return result;
  }
  for (const ns of namespaces) {
    const file = `${ns}.json`;
    if (!files.includes(file)) {
      issues.push({ locale, file, message: 'Dosya eksik' });
      continue;
    }
    let json: unknown;
    try {
      json = JSON.parse(readFileSync(join(localeDir, file), 'utf8'));
    } catch (error) {
      issues.push({ locale, file, message: `Geçersiz JSON: ${(error as Error).message}` });
      continue;
    }
    const flat: Flat = new Map();
    flatten(json, '', flat, issues, { locale, file });
    result.set(ns, flat);
  }
  for (const file of files) {
    if (file.endsWith('.json') && !namespaces.includes(file.slice(0, -5))) {
      issues.push({ locale, file, message: 'Tanımsız ad alanı dosyası' });
    }
  }
  return result;
}

/**
 * Çeviri dosyalarını denetler: her dilde aynı dosyalar ve anahtarlar, boş olmayan değerler,
 * geçerli ICU sözdizimi ve referans dille aynı argüman adları. Sorun listesi boşsa geçer.
 */
export function checkTranslations({ dir, locales, namespaces }: CheckOptions): CheckIssue[] {
  const issues: CheckIssue[] = [];
  const [reference] = locales;
  if (!reference) return [{ locale: '', file: '', message: 'Dil listesi boş' }];

  const data = new Map(locales.map((l) => [l, readLocale(dir, l, namespaces, issues)]));
  const argsCache = new Map<string, Set<string> | null>();

  const argsOf = (locale: string, file: string, key: string, text: string): Set<string> | null => {
    const cacheKey = `${locale}|${file}|${key}`;
    if (argsCache.has(cacheKey)) return argsCache.get(cacheKey) ?? null;
    let args: Set<string> | null = null;
    try {
      args = collectArguments(parse(text, { requiresOtherClause: true }));
    } catch (error) {
      issues.push({
        locale,
        file,
        key,
        message: `ICU sözdizimi hatası: ${(error as Error).message}`,
      });
    }
    argsCache.set(cacheKey, args);
    return args;
  };

  for (const ns of namespaces) {
    const file = `${ns}.json`;
    const ref = data.get(reference)?.get(ns);
    for (const locale of locales) {
      const flat = data.get(locale)?.get(ns);
      if (!flat) continue;
      for (const [key, text] of flat) {
        if (text.trim() === '') issues.push({ locale, file, key, message: 'Boş çeviri' });
        const args = argsOf(locale, file, key, text);
        if (locale === reference || !ref) continue;
        const refText = ref.get(key);
        if (refText === undefined) {
          issues.push({
            locale,
            file,
            key,
            message: `Fazla anahtar (${reference} dosyasında yok)`,
          });
          continue;
        }
        const refArgs = argsOf(reference, file, key, refText);
        if (args && refArgs) {
          const a = [...args].sort().join(',');
          const b = [...refArgs].sort().join(',');
          if (a !== b) {
            issues.push({
              locale,
              file,
              key,
              message: `Argümanlar farklı: {${a}} ≠ ${reference} {${b}}`,
            });
          }
        }
      }
      if (locale !== reference && ref) {
        for (const key of ref.keys()) {
          if (!flat.has(key)) issues.push({ locale, file, key, message: 'Eksik çeviri' });
        }
      }
    }
  }
  return issues;
}

export function formatIssues(issues: readonly CheckIssue[]): string {
  return issues
    .map((i) => `  ✗ [${i.locale}] ${i.file}${i.key ? ` → ${i.key}` : ''}: ${i.message}`)
    .join('\n');
}
