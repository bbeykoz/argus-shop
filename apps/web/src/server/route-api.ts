import { clientIp } from '@argus/bff';
import type { NextRequest } from 'next/server';
import { serverEnv } from '../env';
import { deviceCookieName, validDeviceId } from '../lib/device-cookie';
import { resolveRequestMarket } from '../lib/market';

/**
 * Rota işleyicilerinden (sayfa dışı, dil öneki yok) API'ye oturumsuz çağrı: market, istemci IP'si,
 * tarayıcı ve cihaz kimliği iletilir. Yanıt gövdesi JSON ise döner.
 */
function forwardHeaders(request: NextRequest): Record<string, string> {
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
  return headers;
}

export async function routeApi<T>(
  request: NextRequest,
  path: string,
  body: unknown,
): Promise<{ readonly status: number; readonly data: T | null }> {
  return send<T>(`${serverEnv().apiUrl}${path}`, {
    method: 'POST',
    headers: forwardHeaders(request),
    body: JSON.stringify(body),
    cache: 'no-store',
  });
}

/** Dosya gövdeli çağrı (fotoğrafla arama): baytlar olduğu gibi, istenen dille iletilir. */
export async function routeApiUpload<T>(
  request: NextRequest,
  path: string,
  locale: string,
  file: { readonly type: string; readonly bytes: ArrayBuffer },
): Promise<{ readonly status: number; readonly data: T | null }> {
  return send<T>(`${serverEnv().apiUrl}${path}`, {
    method: 'POST',
    headers: { ...forwardHeaders(request), 'X-Argus-Locale': locale, 'Content-Type': file.type },
    body: file.bytes,
    cache: 'no-store',
  });
}

/** Oturumsuz okuma (ör. arama önerileri): market ve istenen dil iletilir. */
export async function routeApiGet<T>(
  request: NextRequest,
  path: string,
  locale: string,
): Promise<{ readonly status: number; readonly data: T | null }> {
  return send<T>(`${serverEnv().apiUrl}${path}`, {
    method: 'GET',
    headers: { ...forwardHeaders(request), 'X-Argus-Locale': locale },
    cache: 'no-store',
  });
}

/** Oturumsuz görsel okuması (hikâye kartının fotoğrafı); görsel değilse `bytes` null. */
export async function routeApiBytes(
  request: NextRequest,
  path: string,
  locale: string,
): Promise<{ readonly status: number; readonly bytes: ArrayBuffer | null }> {
  try {
    const response = await fetch(`${serverEnv().apiUrl}${path}`, {
      headers: { ...forwardHeaders(request), 'X-Argus-Locale': locale },
      cache: 'no-store',
    });
    const image = response.ok && response.headers.get('content-type')?.startsWith('image/');
    return { status: response.status, bytes: image ? await response.arrayBuffer() : null };
  } catch {
    return { status: 503, bytes: null };
  }
}

async function send<T>(
  url: string,
  init: RequestInit,
): Promise<{ readonly status: number; readonly data: T | null }> {
  try {
    const response = await fetch(url, init);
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
