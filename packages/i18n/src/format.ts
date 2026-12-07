import type { Locale, Money } from '@argus/types';

/**
 * Biçimlendirme için kullanılan Intl yerel ayarları. İngilizce arayüz TR ve BG marketlerinde
 * kullanıldığı için gün önce gelen `en-GB` biçimi seçildi (gg/aa/yyyy).
 */
export const FORMAT_LOCALES = {
  tr: 'tr-TR',
  bg: 'bg-BG',
  en: 'en-GB',
} as const satisfies Record<Locale, string>;

const MINOR_UNIT_FACTOR = 100;

const numberFormatCache = new Map<string, Intl.NumberFormat>();
function cachedNumberFormat(locale: string, options: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = `${locale}|${JSON.stringify(options)}`;
  let format = numberFormatCache.get(key);
  if (!format) {
    format = new Intl.NumberFormat(locale, options);
    numberFormatCache.set(key, format);
  }
  return format;
}

/**
 * Tutarı arayüz diline göre biçimlendirir. Para birimi tutarın kendisinden gelir (market'ten),
 * dil yalnızca ayırıcıları ve sembol konumunu belirler. Hesaplama yapılmaz; sadece gösterim.
 */
export function formatMoney(value: Money, locale: Locale): string {
  return cachedNumberFormat(FORMAT_LOCALES[locale], {
    style: 'currency',
    currency: value.currency,
  }).format(value.amountMinor / MINOR_UNIT_FACTOR);
}

export function formatNumber(value: number, locale: Locale): string {
  return cachedNumberFormat(FORMAT_LOCALES[locale], {}).format(value);
}

/** Tarihi gg.aa.yyyy düzeninde (dilin ayırıcısıyla) ve market saat diliminde biçimlendirir. */
export function formatDate(value: Date, locale: Locale, timeZone: string): string {
  return new Intl.DateTimeFormat(FORMAT_LOCALES[locale], {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone,
  }).format(value);
}

/** Tarih ve saat: gg.aa.yyyy ss:dd (24 saat), market saat diliminde. */
export function formatDateTime(value: Date, locale: Locale, timeZone: string): string {
  return new Intl.DateTimeFormat(FORMAT_LOCALES[locale], {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  }).format(value);
}
