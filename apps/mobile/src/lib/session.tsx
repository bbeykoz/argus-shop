import type { Locale } from '@argus/types';
import Constants from 'expo-constants';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { createApiClient, type ApiClient, type TokenStore } from './api/client';
import {
  isMfaChallenge,
  type ApiError,
  type LoginResponse,
  type LoginSuccess,
  type Me,
} from './api/types';
import { env } from './env';
import { marketLocales } from './market';
import { usePreferences } from './preferences';
import { createSecureTokenStore } from './storage';

export type SessionStatus = 'loading' | 'signedOut' | 'signedIn';

export type LoginOutcome =
  | { readonly kind: 'signedIn' }
  | { readonly kind: 'mfa' }
  | { readonly kind: 'error'; readonly error: ApiError };

export interface RegisterInput {
  readonly email: string;
  readonly password: string;
  readonly displayName: string;
  readonly acceptTerms: boolean;
  readonly marketingOptIn: boolean;
}

export interface Session {
  readonly status: SessionStatus;
  readonly me: Me | null;
  /** Oturum açık ama hesap bilgisi alınamadı; `reloadMe` yeniden dener. */
  readonly meFailed: boolean;
  /** Oturum cihazda saklanan tokenlardan geri yüklendiyse `true` (biyometrik kilit için). */
  readonly restored: boolean;
  /** Giriş 2FA kodu bekliyor mu? */
  readonly mfaPending: boolean;
  readonly api: ApiClient;
  login(email: string, password: string): Promise<LoginOutcome>;
  completeMfa(code: string): Promise<LoginOutcome>;
  cancelMfa(): void;
  register(input: RegisterInput): Promise<ApiError | null>;
  logout(): Promise<void>;
  /** Çıkıştan önce (oturum hâlâ açıkken) çalışır; ör. push cihaz kaydını silmek. */
  onLogout(handler: () => Promise<void>): () => void;
  reloadMe(): Promise<void>;
  /** Dili değiştirir; oturum açıksa hesaptaki dil tercihi de güncellenir (e-posta, bildirim). */
  changeLocale(locale: Locale): Promise<void>;
}

const SessionContext = createContext<Session | null>(null);

export interface SessionProviderProps {
  readonly children: ReactNode;
  /** Testlerde bellek içi depo ve sahte `fetch` verilir. */
  readonly tokens?: TokenStore;
  readonly fetchImpl?: typeof fetch;
}

/**
 * Oturum: tokenlar SecureStore'da, kullanıcı bilgisi (`/v1/me`) bellekte. API istemcisi market,
 * dil ve cihaz başlıklarını tercihlerden okur.
 */
export function SessionProvider({ children, tokens, fetchImpl }: SessionProviderProps) {
  const prefs = usePreferences();
  const { t } = useTranslation();
  const [status, setStatus] = useState<SessionStatus>('loading');
  const [me, setMe] = useState<Me | null>(null);
  const [meFailed, setMeFailed] = useState(false);
  const [restored, setRestored] = useState(false);
  const mfaToken = useRef<string | null>(null);
  const [mfaPending, setMfaPending] = useState(false);

  // İstemci bir kez kurulur; değişen bağlam (market, dil) ref üzerinden okunur.
  const context = useRef({ market: prefs.market, locale: prefs.locale, deviceId: prefs.deviceId });
  context.current = { market: prefs.market, locale: prefs.locale, deviceId: prefs.deviceId };
  const unavailable = useRef(t('common:errors.unavailable'));
  unavailable.current = t('common:errors.unavailable');

  const api = useMemo(
    () =>
      createApiClient({
        baseUrl: env.apiUrl,
        tokens: tokens ?? createSecureTokenStore(),
        fetchImpl,
        unavailableMessage: () => unavailable.current,
        context: () => ({
          market: context.current.market ?? prefs.suggestedMarket,
          locale: context.current.locale,
          deviceId: context.current.deviceId,
        }),
        onSessionExpired: () => {
          setMe(null);
          setStatus('signedOut');
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- istemci uygulama ömrünce tektir
    [],
  );

  const reloadMe = useCallback(async () => {
    setMeFailed(false);
    const result = await api.request<Me>('/v1/me');
    if (result.ok) {
      setMe(result.data);
      setStatus('signedIn');
    } else if (!(await api.hasSession())) {
      setMe(null);
      setStatus('signedOut');
    } else {
      setMeFailed(true);
    }
  }, [api]);

  useEffect(() => {
    void (async () => {
      if (await api.hasSession()) {
        setRestored(true);
        setStatus('signedIn');
        await reloadMe();
      } else {
        setStatus('signedOut');
      }
    })();
  }, [api, reloadMe]);

  const finishLogin = useCallback(
    async (data: LoginSuccess): Promise<LoginOutcome> => {
      await api.signIn(data);
      mfaToken.current = null;
      setMfaPending(false);
      setRestored(false);
      // Hesaptaki dil bu marketin dillerindense arayüz ona geçer.
      const locale = data.user.locale;
      if (locale !== context.current.locale && marketLocales(data.user.market).includes(locale)) {
        await prefs.chooseLocale(locale).catch(() => undefined);
      }
      setStatus('signedIn');
      await reloadMe();
      return { kind: 'signedIn' };
    },
    [api, prefs, reloadMe],
  );

  const login = useCallback(
    async (email: string, password: string): Promise<LoginOutcome> => {
      const result = await api.request<LoginResponse>('/v1/auth/login', {
        method: 'POST',
        auth: false,
        body: { email, password, deviceName: deviceName() },
      });
      if (!result.ok) return { kind: 'error', error: result.error };
      if (isMfaChallenge(result.data)) {
        mfaToken.current = result.data.mfaToken;
        setMfaPending(true);
        return { kind: 'mfa' };
      }
      return finishLogin(result.data);
    },
    [api, finishLogin],
  );

  const completeMfa = useCallback(
    async (code: string): Promise<LoginOutcome> => {
      const token = mfaToken.current;
      if (!token) {
        return {
          kind: 'error',
          error: { status: 401, code: 'auth.errors.mfaInvalid', message: t('auth.mfa.expired') },
        };
      }
      const result = await api.request<LoginSuccess>('/v1/auth/login/mfa', {
        method: 'POST',
        auth: false,
        body: { mfaToken: token, code },
      });
      return result.ok ? finishLogin(result.data) : { kind: 'error', error: result.error };
    },
    [api, finishLogin, t],
  );

  const cancelMfa = useCallback(() => {
    mfaToken.current = null;
    setMfaPending(false);
  }, []);

  const register = useCallback(
    async (input: RegisterInput): Promise<ApiError | null> => {
      const result = await api.request<null>('/v1/auth/register', {
        method: 'POST',
        auth: false,
        body: { ...input, locale: context.current.locale },
      });
      return result.ok ? null : result.error;
    },
    [api],
  );

  const logoutHandlers = useRef(new Set<() => Promise<void>>());
  const onLogout = useCallback((handler: () => Promise<void>) => {
    logoutHandlers.current.add(handler);
    return () => {
      logoutHandlers.current.delete(handler);
    };
  }, []);

  const logout = useCallback(async () => {
    await Promise.all(
      [...logoutHandlers.current].map((handler) => handler().catch(() => undefined)),
    );
    // API'ye ulaşılamasa da cihazdaki oturum silinir; sunucu oturumu süresiyle düşer.
    await api.request<null>('/v1/auth/logout', { method: 'POST' }).catch(() => undefined);
    await api.signOut();
    setMe(null);
    setRestored(false);
    setStatus('signedOut');
  }, [api]);

  const changeLocale = useCallback(
    async (locale: Locale) => {
      await prefs.chooseLocale(locale);
      if (status === 'signedIn') {
        await api.request('/v1/me/profile', { method: 'PATCH', body: { locale } });
      }
    },
    [api, prefs, status],
  );

  const value = useMemo<Session>(
    () => ({
      status,
      me,
      meFailed,
      restored,
      mfaPending,
      api,
      login,
      completeMfa,
      cancelMfa,
      register,
      logout,
      onLogout,
      reloadMe,
      changeLocale,
    }),
    [
      status,
      me,
      meFailed,
      restored,
      mfaPending,
      api,
      login,
      completeMfa,
      cancelMfa,
      register,
      logout,
      onLogout,
      reloadMe,
      changeLocale,
    ],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): Session {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession, SessionProvider içinde kullanılmalı');
  return value;
}

/** Oturum listesinde görünen cihaz adı (ör. "iPhone 17"). */
function deviceName(): string | undefined {
  const name = Constants.deviceName?.trim();
  return name ? name.slice(0, 100) : undefined;
}
