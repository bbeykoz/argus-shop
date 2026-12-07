import { MINOR_UNIT_DIGITS, type Currency, type Locale, type Money } from '@argus/types';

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

const MINOR_DIGITS: Readonly<Record<Currency, number>> = MINOR_UNIT_DIGITS;

function decimalSeparator(locale: Locale): string {
  const parts = cachedNumberFormat(FORMAT_LOCALES[locale], {}).formatToParts(1.5);
  return parts.find((part) => part.type === 'decimal')?.value ?? '.';
}

/** Para biriminin arayüz dilindeki sembolü (giriş alanının yanında gösterilir). */
export function currencySymbol(currency: Currency, locale: Locale): string {
  const parts = cachedNumberFormat(FORMAT_LOCALES[locale], {
    style: 'currency',
    currency,
  }).formatToParts(0);
  return parts.find((part) => part.type === 'currency')?.value ?? currency;
}

/** Fiyat alanını önceden doldurmak için: sembolsüz, binlik ayırıcılı, kuruş varsa ondalıklı. */
export function formatAmountInput(amountMinor: number, currency: Currency, locale: Locale): string {
  const digits = MINOR_DIGITS[currency];
  const factor = 10 ** digits;
  return cachedNumberFormat(FORMAT_LOCALES[locale], {
    minimumFractionDigits: amountMinor % factor === 0 ? 0 : digits,
    maximumFractionDigits: digits,
  }).format(amountMinor / factor);
}

const CURRENCY_MARKS = /\p{Sc}|\b(?:TRY|TL|EUR|EURO|ЕВРО|ЛВ)\b\.?/giu;

/**
 * Kullanıcının yazdığı tutarı en küçük birime çevirir (`1.250,50` → 125050). Dilin ondalık
 * ayırıcısı esastır; binlik ayırıcılar üçlü gruplarla denetlenir. Diğer ayırıcı tek başına ve
 * ardından 1–2 basamakla gelirse ondalık sayılır (Türkçe arayüzde `12.50` yazan kullanıcı).
 * Anlaşılmayan girişte `null`: tutar tahmin edilmez.
 */
export function parseAmountInput(text: string, currency: Currency, locale: Locale): number | null {
  const digits = MINOR_DIGITS[currency];
  const cleaned = text.replace(CURRENCY_MARKS, '').replace(/[\s\u00A0\u202F']/g, '');
  if (!/^\d[\d.,]*$/.test(cleaned)) return null;
  const decimal = decimalSeparator(locale);
  const other = decimal === ',' ? '.' : ',';
  let whole = cleaned;
  let fraction = '';
  const at = cleaned.lastIndexOf(decimal);
  if (at !== -1) {
    whole = cleaned.slice(0, at);
    fraction = cleaned.slice(at + 1);
  } else {
    const last = cleaned.lastIndexOf(other);
    const tail = cleaned.slice(last + 1);
    if (last !== -1 && cleaned.indexOf(other) === last && tail.length <= digits) {
      whole = cleaned.slice(0, last);
      fraction = tail;
    }
  }
  const groups = whole.split(/[.,]/);
  const grouped =
    groups.length === 1 ||
    (/^\d{1,3}$/.test(groups[0] ?? '') && groups.slice(1).every((g) => /^\d{3}$/.test(g)));
  if (!grouped || groups.join('') === '' || !/^\d*$/.test(fraction) || fraction.length > digits) {
    return null;
  }
  const minor = Number(groups.join('')) * 10 ** digits + Number(fraction.padEnd(digits, '0'));
  return Number.isSafeInteger(minor) ? minor : null;
}
