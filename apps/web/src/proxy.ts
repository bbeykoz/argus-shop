import { clientIp, needsRefresh, refreshTokens } from '@argus/bff';
import { getMarketConfig } from '@argus/config';
import { MARKETS, type Market } from '@argus/types';
import { NextResponse, type NextRequest } from 'next/server';
import createMiddleware from 'next-intl/middleware';
import { serverEnv } from './env';
import { routing } from './i18n/routing';
import { resolveRequestMarket } from './lib/market';
import { deviceCookieName, newDeviceCookie, validDeviceId } from './lib/device-cookie';
import { securityHeaders } from './lib/security-headers';
import { clearedSessionCookies, cookieNames, sessionCookies } from './lib/session-cookies';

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

/**
 * Oturum yenileme tek noktada: sayfa gezinmesinde erişim tokenı dolmuşsa (veya dolmak üzereyse)
 * yenilenir ve aynı adrese yönlendirilir; tarayıcı yeni çerezlerle döner. Server Action
 * isteklerinde (POST) yenilemeyi `server/api.ts` yapar.
 */
async function refreshSession(request: NextRequest, market: Market): Promise<NextResponse | null> {
  if (request.method !== 'GET' || request.headers.has('next-action')) return null;
  const env = serverEnv();
  const names = cookieNames(env.cookieSecure);
  const refresh = request.cookies.get(names.refresh)?.value;
  if (!refresh || !needsRefresh(request.cookies.get(names.access)?.value, Date.now())) return null;

  const userAgent = request.headers.get('user-agent');
  const device = validDeviceId(request.cookies.get(deviceCookieName(env.cookieSecure))?.value);
  const result = await refreshTokens(refresh, {
    apiUrl: env.apiUrl,
    headers: {
      'X-Argus-Market': market,
      'X-Forwarded-For': clientIp(request.headers, env.trustedProxyHops, env.clientIpHeader),
      ...(userAgent ? { 'User-Agent': userAgent.slice(0, 400) } : {}),
      ...(device ? { 'X-Argus-Device': device } : {}),
    },
  });
  if (result === 'unavailable') return null;
  const response = NextResponse.redirect(request.nextUrl, 307);
  const cookies =
    result === 'invalid'
      ? clearedSessionCookies(env.cookieSecure)
      : sessionCookies(result, env.cookieSecure);
  for (const cookie of cookies) response.cookies.set(cookie.name, cookie.value, cookie.options);
  return response;
}

export default async function proxy(request: NextRequest) {
  const env = serverEnv();
  // İstek başına nonce'lu CSP (ADR-0080): istek başlığı Next.js'e, yanıt başlığı tarayıcıya.
  // next-intl istek başlıklarını sayfaya aynen iletir.
  const security = securityHeaders(env);
  for (const [name, value] of Object.entries(security.request)) request.headers.set(name, value);
  const market = resolveRequestMarket(request.headers, env);
  const response = (await refreshSession(request, market)) ?? intlByMarket[market](request);
  for (const [name, value] of Object.entries(security.response)) response.headers.set(name, value);
  // Cihaz kimliği ilk ziyarette yazılır (dolandırıcılık skoru, ADR-0047).
  if (!validDeviceId(request.cookies.get(deviceCookieName(env.cookieSecure))?.value)) {
    const cookie = newDeviceCookie(env.cookieSecure);
    response.cookies.set(cookie.name, cookie.value, cookie.options);
  }
  return response;
}

export const config = {
  // API, Next iç yolları, sağlık kontrolü, afişin kısa adresi (`/i/<numara>`) ve uzantılı dosyalar (favicon.ico vb.) hariç.
  matcher: '/((?!api|_next|_vercel|health|i/|.*\\..*).*)',
};
