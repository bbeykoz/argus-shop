import { getMarketConfig, type MarketConfig } from '@argus/config';
import { formatDate, formatDateTime } from '@argus/i18n';
import type { Locale, Market } from '@argus/types';
import { headers } from 'next/headers';
import { getLocale } from 'next-intl/server';
import { serverEnv } from '../env';
import { resolveRequestMarket } from '../lib/market';

export interface PageContext {
  readonly market: Market;
  readonly locale: Locale;
  readonly config: MarketConfig;
  /** `gg.aa.yyyy`, marketin saat diliminde. */
  readonly date: (value: string | Date) => string;
  readonly dateTime: (value: string | Date) => string;
}

/** İsteğin marketi (alan adından), dili ve biçimlendiriciler. */
export async function pageContext(): Promise<PageContext> {
  const market = resolveRequestMarket(await headers(), serverEnv());
  const locale = (await getLocale()) as Locale;
  const config = getMarketConfig(market);
  return {
    market,
    locale,
    config,
    date: (value) => formatDate(new Date(value), locale, config.timeZone),
    dateTime: (value) => formatDateTime(new Date(value), locale, config.timeZone),
  };
}
