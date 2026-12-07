import { getMarketConfig } from '@argus/config';
import { MARKETS, type Market } from '@argus/types';
import type { NextRequest } from 'next/server';
import createMiddleware from 'next-intl/middleware';
import { serverEnv } from './env';
import { routing } from './i18n/routing';
import { resolveRequestMarket } from './lib/market';

/**
 * Market'e göre varsayılan dil: TR alan adında Türkçe, BG alan adında Bulgarca.
 * Kullanıcı başka dil seçerse (URL öneki veya NEXT_LOCALE çerezi) o geçerlidir.
 */
const intlByMarket = Object.fromEntries(
  MARKETS.map((market) => [
    market,
    createMiddleware({ ...routing, defaultLocale: getMarketConfig(market).defaultLocale }),
  ]),
) as Record<Market, ReturnType<typeof createMiddleware>>;

export default function proxy(request: NextRequest) {
  const market = resolveRequestMarket(request.headers, serverEnv());
  return intlByMarket[market](request);
}

export const config = {
  // API, Next iç yolları, sağlık kontrolü ve uzantılı dosyalar (favicon.ico vb.) hariç.
  matcher: '/((?!api|_next|_vercel|health|.*\\..*).*)',
};
