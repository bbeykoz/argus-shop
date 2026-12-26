import { formatMoney, formatNumber } from '@argus/i18n/client';
import type { Currency, Locale } from '@argus/types';
import type { Range } from './range-slider';

/** Aralık alanının ölçüsü: tutar (en küçük birim) ya da katalog birimli sayı. */
export type Measure =
  | { readonly kind: 'money'; readonly currency: Currency }
  | { readonly kind: 'number'; readonly unit: string | null };

export function measureText(value: number, measure: Measure, locale: Locale): string {
  if (measure.kind === 'money') {
    return formatMoney({ amountMinor: value, currency: measure.currency }, locale);
  }
  const text = formatNumber(value, locale);
  return measure.unit ? `${text} ${measure.unit}` : text;
}

/** Aralığın kısa yazılışı: `2018 – 2022`, `≥ 150 hp`, `≤ 100.000 km`; sınırsızsa null. */
export function rangeLabel(range: Range, measure: Measure, locale: Locale): string | null {
  const { min, max } = range;
  const text = (value: number) => measureText(value, measure, locale);
  if (min !== undefined && max !== undefined) {
    if (min === max) return text(min);
    // Birim bir kez yazılır: `100 – 150 hp`.
    const low = measure.kind === 'number' ? formatNumber(min, locale) : text(min);
    return `${low} – ${text(max)}`;
  }
  if (min !== undefined) return `≥ ${text(min)}`;
  return max !== undefined ? `≤ ${text(max)}` : null;
}
