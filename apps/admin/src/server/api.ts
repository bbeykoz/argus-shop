import { clientIp, refreshTokens, type TokenPair } from '@argus/bff';
import { cookies, headers } from 'next/headers';
import { getLocale, getTranslations } from 'next-intl/server';
import { serverEnv } from '../env';
import { cookieNames, sessionCookies } from '../lib/session-cookies';

export interface FieldIssue {
  readonly field: string;
  readonly code: string;
}

export interface ApiError {
  readonly status: number;
  /** API'nin sabit hata kodu (çeviri anahtarı), ör. `staff.errors.forbidden`. */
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
  readonly body?: unknown;
  /** Oturum tokenını gönder (varsayılan: evet). */
  readonly auth?: boolean;
  /** Çerezdeki yerine bu erişim tokenı (giriş adımında, çerez yazılmadan önce). */
  readonly token?: string;
}

/** API'ye gidecek bağlam başlıkları: market, dil, istemci IP'si ve tarayıcı. */
async function forwardHeaders(): Promise<Record<string, string>> {
  const incoming = await headers();
  const env = serverEnv();
  const result: Record<string, string> = {
    'X-Argus-Market': env.defaultMarket,
    'X-Argus-Locale': await getLocale(),
    'X-Forwarded-For': clientIp(incoming, env.trustedProxyHops, env.clientIpHeader),
  };
  const userAgent = incoming.get('user-agent');
  if (userAgent) result['User-Agent'] = userAgent.slice(0, 400);
  return result;
}

/**
 * Sunucu tarafında API çağrısı (BFF, web ile aynı model: ADR-0009). Tarayıcı API'ye ve
 * tokenlara hiç erişmez. Erişim tokenı dolmuşsa bir kez yenilenip tekrar denenir.
 */
export async function api<T>(path: string, options: ApiOptions = {}): Promise<ApiResult<T>> {
  const env = serverEnv();
  const jar = await cookies();
  const names = cookieNames(env.cookieSecure);
  const base = await forwardHeaders();
  const useAuth = options.auth ?? true;

  const call = async (token: string | undefined) => {
    const requestHeaders: Record<string, string> = { ...base };
    if (options.body !== undefined) requestHeaders['Content-Type'] = 'application/json';
    if (useAuth && token) requestHeaders.Authorization = `Bearer ${token}`;
    return fetch(`${env.apiUrl}${path}`, {
      method: options.method ?? 'GET',
      headers: requestHeaders,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: 'no-store',
    });
  };

  let response: Response;
  try {
    response = await call(options.token ?? jar.get(names.access)?.value);
    const refresh = jar.get(names.refresh)?.value;
    if (response.status === 401 && useAuth && !options.token && refresh) {
      const result = await refreshTokens(refresh, { apiUrl: env.apiUrl, headers: base });
      if (typeof result === 'object') {
        await trySetSession(result);
        response = await call(result.accessToken);
      }
    }
  } catch {
    const t = await getTranslations('common');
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
