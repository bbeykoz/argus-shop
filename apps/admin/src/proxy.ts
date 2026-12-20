import { clientIp, needsRefresh, refreshTokens } from '@argus/bff';
import { NextResponse, type NextRequest } from 'next/server';
import createMiddleware from 'next-intl/middleware';
import { serverEnv } from './env';
import { routing } from './i18n/routing';
import { securityHeaders } from './lib/security-headers';
import { clearedSessionCookies, cookieNames, sessionCookies } from './lib/session-cookies';

const intl = createMiddleware(routing);

/**
 * Oturum yenileme tek noktada (web ile aynı, ADR-0009): sayfa gezinmesinde erişim tokenı
 * dolmuşsa yenilenir ve aynı adrese yönlendirilir. Server Action isteklerinde yenilemeyi
 * `server/api.ts` yapar.
 */
async function refreshSession(request: NextRequest): Promise<NextResponse | null> {
  if (request.method !== 'GET' || request.headers.has('next-action')) return null;
  const env = serverEnv();
  const names = cookieNames(env.cookieSecure);
  const refresh = request.cookies.get(names.refresh)?.value;
  if (!refresh || !needsRefresh(request.cookies.get(names.access)?.value, Date.now())) return null;

  const userAgent = request.headers.get('user-agent');
  const result = await refreshTokens(refresh, {
    apiUrl: env.apiUrl,
    headers: {
      'X-Argus-Market': env.defaultMarket,
      'X-Forwarded-For': clientIp(request.headers, env.trustedProxyHops, env.clientIpHeader),
      ...(userAgent ? { 'User-Agent': userAgent.slice(0, 400) } : {}),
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
  // İstek başına nonce'lu CSP (ADR-0080); next-intl istek başlıklarını sayfaya iletir.
  const security = securityHeaders(serverEnv());
  for (const [name, value] of Object.entries(security.request)) request.headers.set(name, value);
  const response = (await refreshSession(request)) ?? intl(request);
  for (const [name, value] of Object.entries(security.response)) response.headers.set(name, value);
  return response;
}

export const config = {
  matcher: '/((?!api|_next|_vercel|health|.*\\..*).*)',
};
