import { getMarketConfig } from '@argus/config';
import { FORMAT_LOCALES, formatDate, formatMoney, formatNumber } from '@argus/i18n';
import { money, type Locale, type Market } from '@argus/types';
import type { TFunction } from 'i18next';
import type { DisplayAttribute, MoneyView } from './api/listing-types';

export function priceText(price: MoneyView | null, locale: Locale): string | null {
  return price ? formatMoney(money(price.amountMinor, price.currency), locale) : null;
}

/** Fiyat düştüyse önceki fiyat (aynı para biriminde ve daha yüksekse). */
export function droppedFrom(price: MoneyView | null, previous: MoneyView | null): MoneyView | null {
  return price &&
    previous &&
    previous.currency === price.currency &&
    previous.amountMinor > price.amountMinor
    ? previous
    : null;
}

/** "Kadıköy, İstanbul" */
export function placeText(place: readonly string[]): string {
  return place.filter(Boolean).join(', ');
}

export function dateText(iso: string, locale: Locale, market: Market): string {
  return formatDate(new Date(iso), locale, getMarketConfig(market).timeZone);
}

/** İlan özelliğinin görünen değeri (seçenek etiketi, birimli sayı, evet/hayır). */
export function attributeText(attribute: DisplayAttribute, locale: Locale, t: TFunction): string {
  const { value, label, unit } = attribute;
  if (label) return label;
  if (typeof value === 'boolean') return value ? t('listing.yes') : t('listing.no');
  if (Array.isArray(value)) return value.join(', ');
  if (typeof value === 'number') {
    const text = formatNumber(value, locale);
    return unit ? `${text} ${unit}` : text;
  }
  return unit ? `${String(value)} ${unit}` : String(value);
}

/** Satıcı puanı tek ondalıkla, dilin ondalık ayırıcısıyla ("4,5" / "4.5"). */
export function ratingText(rating: number, locale: Locale): string {
  return new Intl.NumberFormat(FORMAT_LOCALES[locale], {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(rating);
}
