import { clientIp } from '@argus/bff';
import type { NextRequest } from 'next/server';
import { serverEnv } from '../env';
import { deviceCookieName, validDeviceId } from '../lib/device-cookie';
import { resolveRequestMarket } from '../lib/market';

/**
 * Rota işleyicilerinden (sayfa dışı, dil öneki yok) API'ye oturumsuz çağrı: market, istemci IP'si,
 * tarayıcı ve cihaz kimliği iletilir. Yanıt gövdesi JSON ise döner.
 */
export async function routeApi<T>(
  request: NextRequest,
  path: string,
  body: unknown,
): Promise<{ readonly status: number; readonly data: T | null }> {
  const env = serverEnv();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Argus-Market': resolveRequestMarket(request.headers, env),
    'X-Forwarded-For': clientIp(request.headers, env.trustedProxyHops, env.clientIpHeader),
  };
  const userAgent = request.headers.get('user-agent');
  if (userAgent) headers['User-Agent'] = userAgent.slice(0, 400);
  const device = validDeviceId(request.cookies.get(deviceCookieName(env.cookieSecure))?.value);
  if (device) headers['X-Argus-Device'] = device;
  try {
    const response = await fetch(`${env.apiUrl}${path}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      cache: 'no-store',
    });
    const data = response.headers.get('content-type')?.includes('application/json')
      ? ((await response.json()) as T)
      : null;
    return { status: response.status, data };
  } catch {
    return { status: 503, data: null };
  }
}

/** İstek bu sitenin sayfasından mı (gösterim sayacı başka sitelerden beslenmesin)? */
export function sameOrigin(request: NextRequest): boolean {
  const site = request.headers.get('sec-fetch-site');
  if (site) return site === 'same-origin';
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try {
    return new URL(origin).host === request.headers.get('host');
  } catch {
    return false;
  }
}
