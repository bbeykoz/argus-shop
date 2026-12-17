import { getMarketConfig } from '@argus/config';
import { formatDate, formatDateTime, formatMoney, formatNumber } from '@argus/i18n';
import type { Locale, Market } from '@argus/types';
import { getLocale } from 'next-intl/server';
import type { MoneyView } from '../lib/moderation';

export interface Formatters {
  readonly locale: Locale;
  /** Arayüz dilinde, marketin saat diliminde `gg.aa.yyyy ss:dd`. */
  readonly dateTime: (value: string) => string;
  readonly money: (value: MoneyView | null) => string | null;
  /** Takvim günü (`yyyy-aa-gg`, marketin yerel günü) `gg.aa.yyyy` olarak. */
  readonly day: (value: string) => string;
  /** Tam sayı, arayüz dilinin basamak ayırıcısıyla. */
  readonly number: (value: number) => string;
}

/** Biçimlendiriciler: yalnızca `formatMoney` / `formatDateTime` (CLAUDE.md Bölüm 7). */
export async function formatters(market: Market): Promise<Formatters> {
  const locale = (await getLocale()) as Locale;
  const { timeZone } = getMarketConfig(market);
  return {
    locale,
    dateTime: (value) => formatDateTime(new Date(value), locale, timeZone),
    money: (value) => (value ? formatMoney(value, locale) : null),
    // Gün zaten yerel takvim günüdür: UTC gece yarısı olarak okunup UTC'de biçimlenir.
    day: (value) => formatDate(new Date(`${value}T00:00:00Z`), locale, 'UTC'),
    number: (value) => formatNumber(value, locale),
  };
}
