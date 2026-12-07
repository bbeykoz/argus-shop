import type { Locale } from '@argus/types';
import { IntlMessageFormat, type PrimitiveType } from 'intl-messageformat';
import { FORMAT_LOCALES } from './format.js';
import { getMessages, type MessageKey } from './messages.js';

export class MissingTranslationError extends Error {
  constructor(locale: Locale, key: string) {
    super(`Çeviri bulunamadı: ${locale}:${key}`);
    this.name = 'MissingTranslationError';
  }
}

function lookup(locale: Locale, key: string): string {
  let node: unknown = getMessages(locale);
  for (const segment of key.split('.')) {
    if (typeof node !== 'object' || node === null || !(segment in node)) {
      throw new MissingTranslationError(locale, key);
    }
    node = (node as Record<string, unknown>)[segment];
  }
  if (typeof node !== 'string') throw new MissingTranslationError(locale, key);
  return node;
}

export type TranslateValues = Record<string, PrimitiveType>;
export type Translator = (key: MessageKey, values?: TranslateValues) => string;

const formatCache = new Map<string, IntlMessageFormat>();

/**
 * Sunucu tarafı (API, e-posta/SMS şablonları) için ICU MessageFormat çevirmeni.
 * Web tarafı aynı mesajları next-intl ile, mobil i18next-icu ile kullanır.
 */
export function createTranslator(locale: Locale): Translator {
  return (key, values) => {
    const cacheKey = `${locale}:${key}`;
    let format = formatCache.get(cacheKey);
    if (!format) {
      format = new IntlMessageFormat(lookup(locale, key), FORMAT_LOCALES[locale]);
      formatCache.set(cacheKey, format);
    }
    return String(format.format(values));
  };
}
