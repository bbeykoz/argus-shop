import { z } from 'zod';

/**
 * Arayüz dilleri. Kısa kod (`tr`, `bg`, `en`) URL önekinde ve çeviri klasör adlarında kullanılır;
 * `LOCALE_TAGS` ise `Intl` biçimlendirmesi ve kullanıcı tercihi için BCP 47 etiketidir.
 * Bkz. CLAUDE.md Bölüm 6.2 ve docs/adr/0002-market-ve-locale-modeli.md.
 */
export const LOCALES = ['tr', 'bg', 'en'] as const;
export type Locale = (typeof LOCALES)[number];
export const localeSchema = z.enum(LOCALES);

export const LOCALE_TAGS = {
  tr: 'tr-TR',
  bg: 'bg-BG',
  en: 'en',
} as const satisfies Record<Locale, string>;
export type LocaleTag = (typeof LOCALE_TAGS)[Locale];

export function isLocale(value: unknown): value is Locale {
  return localeSchema.safeParse(value).success;
}

/** `tr-TR`, `bg`, `EN-us` gibi bir etiketi desteklenen kısa koda indirger; desteklenmiyorsa `undefined`. */
export function toLocale(tag: string): Locale | undefined {
  const base = tag.trim().toLowerCase().split(/[-_]/)[0];
  return isLocale(base) ? base : undefined;
}
