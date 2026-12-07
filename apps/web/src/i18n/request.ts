import { getMarketConfig } from '@argus/config';
import { getMessages } from '@argus/i18n';
import { headers } from 'next/headers';
import { hasLocale } from 'next-intl';
import { getRequestConfig } from 'next-intl/server';
import { serverEnv } from '../env';
import { resolveRequestMarket } from '../lib/market';
import { routing } from './routing';

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;
  const market = resolveRequestMarket(await headers(), serverEnv());

  return {
    locale,
    messages: getMessages(locale),
    // Tarih/saat gösterimi marketin saat diliminde (TR: İstanbul, BG: Sofya).
    timeZone: getMarketConfig(market).timeZone,
  };
});
