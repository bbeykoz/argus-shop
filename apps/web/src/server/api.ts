import { clientIp, refreshTokens, type TokenPair } from '@argus/bff';
import { cookies, headers } from 'next/headers';
import type { Locale } from '@argus/types';
import { getLocale, getTranslations } from 'next-intl/server';
import { serverEnv } from '../env';
import { resolveRequestMarket } from '../lib/market';
import { deviceCookieName, validDeviceId } from '../lib/device-cookie';
import { cookieNames, sessionCookies } from '../lib/session-cookies';
import { actAsCookieName, validActAs } from '../lib/act-as-cookie';
import { isDelegablePath } from '../lib/stores';

export interface FieldIssue {
  readonly field: string;
  readonly code: string;
}

export interface ApiError {
  readonly status: number;
  /** API'nin sabit hata kodu (çeviri anahtarı), ör. `auth.errors.invalidCredentials`. */
  readonly code: string;
  /** İsteğin dilinde, kullanıcıya gösterilebilir mesaj. */
  readonly message: string;
  readonly fields?: readonly FieldIssue[];
}

export type ApiResult<T> =
  | { readonly ok: true; readonly status: number; readonly data: T }
  | { readonly ok: false; readonly error: ApiError };

export interface ApiOptions {
  readonly method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** JSON olarak gider; `Uint8Array` ise dosyanın kendisidir ve olduğu gibi gider. */
  readonly body?: unknown;
  /** Oturum tokenını gönder (varsayılan: evet). */
  readonly auth?: boolean;
  /** Ek başlıklar (ör. `Idempotency-Key`). */
  readonly headers?: Readonly<Record<string, string>>;
  /** Dil öneki olmayan rotalarda (`/api/...`) sayfanın dili; verilmezse isteğin dili. */
  readonly locale?: Locale | undefined;
}

/** API'ye gidecek bağlam başlıkları: market, dil, istemci IP'si ve tarayıcı. */
export async function forwardHeaders(locale?: Locale): Promise<Record<string, string>> {
  const incoming = await headers();
  const env = serverEnv();
  const result: Record<string, string> = {
    'X-Argus-Market': resolveRequestMarket(incoming, env),
    'X-Argus-Locale': locale ?? (await getLocale()),
    'X-Forwarded-For': clientIp(incoming, env.trustedProxyHops, env.clientIpHeader),
  };
  const userAgent = incoming.get('user-agent');
  if (userAgent) result['User-Agent'] = userAgent.slice(0, 400);
  const device = validDeviceId((await cookies()).get(deviceCookieName(env.cookieSecure))?.value);
  if (device) result['X-Argus-Device'] = device;
  return result;
}

/**
 * Sunucu tarafında API çağrısı (BFF). Tarayıcı API'ye ve tokenlara hiç erişmez. Erişim tokenının
 * süresi dolmuşsa bir kez yenilenip tekrar denenir; yeni çerezler yalnızca yazılabildiği
 * bağlamda (Server Action) yazılır, sayfa çiziminde yenilemeyi `proxy.ts` yapar.
 */
export async function api<T>(path: string, options: ApiOptions = {}): Promise<ApiResult<T>> {
  const env = serverEnv();
  const jar = await cookies();
  const names = cookieNames(env.cookieSecure);
  const base = await forwardHeaders(options.locale);
  const useAuth = options.auth ?? true;

  const method = options.method ?? 'GET';
  // Mağaza adına çalışma (ADR-0058): başlık yalnızca temsil edilebilen uçlara.
  const actAs = useAuth ? validActAs(jar.get(actAsCookieName(env.cookieSecure))?.value) : undefined;
  const delegated: Record<string, string> =
    actAs && isDelegablePath(method, path) ? { 'X-Act-As': actAs } : {};

  const { body: payload } = options;
  const raw = payload instanceof Uint8Array;
  const call = async (token: string | undefined) => {
    const requestHeaders: Record<string, string> = { ...options.headers, ...base, ...delegated };
    if (payload !== undefined) {
      requestHeaders['Content-Type'] = raw ? 'application/octet-stream' : 'application/json';
    }
    if (useAuth && token) requestHeaders.Authorization = `Bearer ${token}`;
    return fetch(`${env.apiUrl}${path}`, {
      method,
      headers: requestHeaders,
      body:
        payload === undefined
          ? undefined
          : raw
            ? (payload as Uint8Array<ArrayBuffer>)
            : JSON.stringify(payload),
      cache: 'no-store',
    });
  };

  let response: Response;
  try {
    response = await call(jar.get(names.access)?.value);
    const refresh = jar.get(names.refresh)?.value;
    if (response.status === 401 && useAuth && refresh) {
      const result = await refreshTokens(refresh, { apiUrl: env.apiUrl, headers: base });
      if (typeof result === 'object') {
        await trySetSession(result);
        response = await call(result.accessToken);
      }
    }
  } catch {
    const locale = options.locale ?? (await getLocale());
    const t = await getTranslations({ locale, namespace: 'common' });
    return {
      ok: false,
      error: { status: 503, code: 'common.errors.unavailable', message: t('errors.unavailable') },
    };
  }

  if (response.ok) {
    const text = await response.text();
    return { ok: true, status: response.status, data: (text ? JSON.parse(text) : null) as T };
  }
  const body = (await response.json().catch(() => ({}))) as Partial<ApiError>;
  return {
    ok: false,
    error: {
      status: response.status,
      code: body.code ?? 'common.errors.unavailable',
      message: body.message ?? '',
      ...(body.fields ? { fields: body.fields } : {}),
    },
  };
}

/** Server Action içinde çerezleri yazar; sayfa çiziminde (yazılamaz) sessizce geçer. */
async function trySetSession(pair: TokenPair): Promise<void> {
  try {
    await setSession(pair);
  } catch {
    // Server Component bağlamı: çerez yazılamaz; bir sonraki gezinmede proxy yeniler.
  }
}

export async function setSession(pair: TokenPair): Promise<void> {
  const jar = await cookies();
  for (const cookie of sessionCookies(pair, serverEnv().cookieSecure)) {
    jar.set(cookie.name, cookie.value, cookie.options);
  }
}
