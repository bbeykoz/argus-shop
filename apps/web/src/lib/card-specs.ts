import { formatNumber } from '@argus/i18n/client';
import type { Locale } from '@argus/types';
import type { ListingCard } from './listing-api';

/** Sayının yanına yazılan birimler; öbür alanlar (yıl, oda, yakıt) birimsizdir. */
export interface SpecUnits {
  readonly km: string;
  readonly area: string;
  readonly hours: string;
}

/** Kartın bilgi satırı: "2022 · 84.500 km · Dizel", "3+1 · 152 m²"; bilgi yoksa `null`. */
export function specLine(
  specs: ListingCard['specs'],
  units: SpecUnits,
  locale: Locale,
): string | null {
  const parts = (specs ?? []).map(({ key, value }) => {
    // Yıl bir ad gibidir, gruplanmaz: "2022".
    const text =
      typeof value === 'number' && key !== 'year' ? formatNumber(value, locale) : String(value);
    const unit = key === 'km' || key === 'area' || key === 'hours' ? units[key] : null;
    return unit ? `${text}\u00a0${unit}` : text;
  });
  return parts.length > 0 ? parts.join(' · ') : null;
}
