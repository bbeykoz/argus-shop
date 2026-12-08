import { getMarketConfig } from '@argus/config';
import { formatDateTime, formatMoney } from '@argus/i18n';
import type { Locale, Market } from '@argus/types';
import { getLocale } from 'next-intl/server';
import type { MoneyView } from '../lib/moderation';

export interface Formatters {
  readonly locale: Locale;
  /** Arayüz dilinde, marketin saat diliminde `gg.aa.yyyy ss:dd`. */
  readonly dateTime: (value: string) => string;
  readonly money: (value: MoneyView | null) => string | null;
}

/** Biçimlendiriciler: yalnızca `formatMoney` / `formatDateTime` (CLAUDE.md Bölüm 7). */
export async function formatters(market: Market): Promise<Formatters> {
  const locale = (await getLocale()) as Locale;
  const { timeZone } = getMarketConfig(market);
  return {
    locale,
    dateTime: (value) => formatDateTime(new Date(value), locale, timeZone),
    money: (value) => (value ? formatMoney(value, locale) : null),
  };
}
