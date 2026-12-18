import type { Locale, Market } from '@argus/types';
import type { ApiError, ApiResult, TokenPair } from './types';

/** Cihazda saklanan oturum (SecureStore). */
export interface StoredSession {
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly refreshTokenExpiresAt: string;
}

export interface TokenStore {
  get(): Promise<StoredSession | null>;
  set(session: StoredSession): Promise<void>;
  clear(): Promise<void>;
}

export interface RequestContext {
  readonly market: Market;
  readonly locale: Locale;
  readonly deviceId: string;
}

export interface ApiOptions {
  readonly method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  readonly body?: unknown;
  /** Erişim tokenını gönder (varsayılan: evet). */
  readonly auth?: boolean;
  readonly headers?: Readonly<Record<string, string>>;
}

export interface ApiClientDeps {
  readonly baseUrl: string;
  readonly context: () => RequestContext;
  readonly tokens: TokenStore;
  /** Ağ hatasında gösterilecek, kullanıcının dilindeki mesaj. */
  readonly unavailableMessage: () => string;
  /** Yenileme tokenı geçersiz: oturum kapandı (giriş ekranına dönülür). */
  readonly onSessionExpired?: () => void;
  readonly fetchImpl?: typeof fetch;
}

export type RefreshOutcome = 'ok' | 'invalid' | 'unavailable';

export interface ApiClient {
  request<T>(path: string, options?: ApiOptions): Promise<ApiResult<T>>;
  /** Yeni token çiftini saklar (giriş, 2FA). */
  signIn(pair: TokenPair): Promise<void>;
  signOut(): Promise<void>;
  hasSession(): Promise<boolean>;
}

export const UNAVAILABLE_CODE = 'common.errors.unavailable';

export function toStoredSession(pair: TokenPair): StoredSession {
  return {
    accessToken: pair.accessToken,
    refreshToken: pair.refreshToken,
    refreshTokenExpiresAt: pair.refreshTokenExpiresAt,
  };
}

/**
 * Mobil API istemcisi. Bağlam başlıklarını (market, dil, cihaz) ekler; erişim tokenının süresi
 * dolmuşsa (401) yenileme tokenını bir kez çevirip isteği tekrarlar.
 *
 * Yenileme tek uçuşludur: aynı anda 401 alan istekler aynı yenilemeyi bekler. API kullanılmış bir
 * yenileme tokenının tekrar geldiğini görürse oturumu kapatır (token hırsızlığı tespiti), bu
 * yüzden aynı token iki kez gönderilmemelidir.
 */
export function createApiClient(deps: ApiClientDeps): ApiClient {
  const fetchImpl = deps.fetchImpl ?? fetch;
  let inFlight: Promise<RefreshOutcome> | null = null;

  const contextHeaders = (): Record<string, string> => {
    const ctx = deps.context();
    return {
      'X-Argus-Market': ctx.market,
      'X-Argus-Locale': ctx.locale,
      'X-Argus-Device': ctx.deviceId,
      'Accept-Language': ctx.locale,
    };
  };

  const unavailable = (): ApiResult<never> => ({
    ok: false,
    error: { status: 503, code: UNAVAILABLE_CODE, message: deps.unavailableMessage() },
  });

  const doRefresh = async (): Promise<RefreshOutcome> => {
    const session = await deps.tokens.get();
    if (!session) return 'invalid';
    let response: Response;
    try {
      response = await fetchImpl(`${deps.baseUrl}/v1/auth/refresh`, {
        method: 'POST',
        headers: { ...contextHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: session.refreshToken }),
      });
    } catch {
      return 'unavailable';
    }
    if (response.ok) {
      await deps.tokens.set(toStoredSession((await response.json()) as TokenPair));
      return 'ok';
    }
    if (response.status === 400 || response.status === 401) {
      await deps.tokens.clear();
      deps.onSessionExpired?.();
      return 'invalid';
    }
    return 'unavailable';
  };

  const refresh = (): Promise<RefreshOutcome> => {
    inFlight ??= doRefresh().finally(() => {
      inFlight = null;
    });
    return inFlight;
  };

  const send = (path: string, options: ApiOptions, token: string | undefined) => {
    const headers: Record<string, string> = { ...options.headers, ...contextHeaders() };
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;
    return fetchImpl(`${deps.baseUrl}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  };

  return {
    async request<T>(path: string, options: ApiOptions = {}): Promise<ApiResult<T>> {
      const useAuth = options.auth ?? true;
      let response: Response;
      try {
        // Başka bir istek yeniliyorsa bitmesini bekle: eski tokenla boşuna 401 alınmaz.
        if (useAuth && inFlight) await inFlight;
        const used = useAuth ? (await deps.tokens.get())?.accessToken : undefined;
        response = await send(path, options, used);
        if (response.status === 401 && used) {
          const current = (await deps.tokens.get())?.accessToken;
          // Bu istek beklerken başka biri tokenı yenilediyse doğrudan yeni tokenla dene.
          const outcome = current && current !== used ? 'ok' : await refresh();
          if (outcome === 'ok') {
            response = await send(path, options, (await deps.tokens.get())?.accessToken);
          } else if (outcome === 'unavailable') {
            return unavailable();
          }
        }
      } catch {
        return unavailable();
      }
      return parse<T>(response);
    },
    signIn: (pair) => deps.tokens.set(toStoredSession(pair)),
    signOut: () => deps.tokens.clear(),
    hasSession: async () => (await deps.tokens.get()) !== null,
  };
}

async function parse<T>(response: Response): Promise<ApiResult<T>> {
  if (response.ok) {
    const text = await response.text();
    return { ok: true, status: response.status, data: (text ? JSON.parse(text) : null) as T };
  }
  const body = (await response.json().catch(() => ({}))) as Partial<ApiError>;
  return {
    ok: false,
    error: {
      status: response.status,
      code: body.code ?? UNAVAILABLE_CODE,
      message: body.message ?? '',
      ...(body.fields ? { fields: body.fields } : {}),
    },
  };
}
