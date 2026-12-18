import { getMarketConfig, listMarketConfigs, negotiateLocale } from '@argus/config';
import type { Locale, Market } from '@argus/types';

/**
 * İlk açılışta önerilecek market: cihazın bölge kodu bir marketin ülke koduysa o, değilse
 * yapılandırmadaki ilk market. Yalnızca öneridir; kullanıcı seçer (CLAUDE.md 6.1).
 */
export function suggestMarket(regions: readonly (string | null | undefined)[]): Market {
  const configs = listMarketConfigs();
  for (const region of regions) {
    const match = configs.find((config) => config.code === region?.toUpperCase());
    if (match) return match.code;
  }
  const first = configs[0];
  if (!first) throw new Error('Yapılandırmada market yok');
  return first.code;
}

/**
 * Arayüz dili: kullanıcının seçtiği dil market tarafından destekleniyorsa o; yoksa cihaz
 * dillerinden market'in desteklediği ilki; o da yoksa market'in varsayılan dili.
 */
export function resolveLocale(
  market: Market,
  preferred: Locale | null,
  deviceTags: readonly string[],
): Locale {
  if (preferred && getMarketConfig(market).supportedLocales.includes(preferred)) return preferred;
  return negotiateLocale(market, deviceTags);
}

export function marketLocales(market: Market): readonly Locale[] {
  return getMarketConfig(market).supportedLocales;
}
