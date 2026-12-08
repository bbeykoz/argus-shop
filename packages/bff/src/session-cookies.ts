/**
 * Oturum çerezlerinin adları ve ayarları (BFF, ADR-0006 / ADR-0009 / ADR-0017). Her uygulama
 * kendi önekini kullanır: web `argus_*`, yönetim paneli `argus_admin_*`. Çerezler bağlantı
 * noktasına göre ayrılmadığı için (localhost:3000 ve :3001) adlar da ayrı olmalıdır.
 */
export interface CookieNames {
  readonly access: string;
  readonly refresh: string;
  readonly mfa: string;
}

export interface TokenPair {
  readonly accessToken: string;
  readonly expiresIn: number;
  readonly refreshToken: string;
  readonly refreshTokenExpiresAt: string;
}

export type CookieSameSite = 'lax' | 'strict';

export interface CookieToSet {
  readonly name: string;
  readonly value: string;
  readonly options: {
    readonly httpOnly: true;
    readonly secure: boolean;
    readonly sameSite: CookieSameSite;
    readonly path: '/';
    readonly maxAge: number;
  };
}

export interface SessionCookieKit {
  readonly cookieNames: (secure: boolean) => CookieNames;
  /** Token çiftinden yazılacak çerezler. Tarayıcı JavaScript'i tokenları okuyamaz (httpOnly). */
  readonly sessionCookies: (pair: TokenPair, secure: boolean, now?: number) => CookieToSet[];
  readonly clearedSessionCookies: (secure: boolean) => CookieToSet[];
  readonly mfaCookie: (token: string, expiresIn: number, secure: boolean) => CookieToSet;
}

export interface SessionCookieOptions {
  /** Çerez adlarının kökü, ör. `argus` → `argus_at`, `argus_rt`, `argus_mfa`. */
  readonly prefix: string;
  /** Web `lax` (e-postadaki bağlantıyla gelen ziyaretçi oturumlu açılsın); yönetim `strict`. */
  readonly sameSite: CookieSameSite;
}

export function sessionCookieKit({ prefix, sameSite }: SessionCookieOptions): SessionCookieKit {
  if (!/^[a-z][a-z_]*$/.test(prefix)) throw new Error(`Geçersiz çerez öneki: ${prefix}`);

  const cookieNames = (secure: boolean): CookieNames => {
    // `__Host-` öneki: yalnızca HTTPS, alan adı belirtilemez, yol `/` (alt alan adı saldırılarına
    // karşı).
    const host = secure ? '__Host-' : '';
    return {
      access: `${host}${prefix}_at`,
      refresh: `${host}${prefix}_rt`,
      mfa: `${host}${prefix}_mfa`,
    };
  };
  const cookie = (name: string, value: string, maxAge: number, secure: boolean): CookieToSet => ({
    name,
    value,
    options: { httpOnly: true, secure, sameSite, path: '/', maxAge },
  });

  return {
    cookieNames,
    sessionCookies(pair, secure, now = Date.now()) {
      const names = cookieNames(secure);
      const refreshSeconds = Math.max(
        0,
        Math.floor((new Date(pair.refreshTokenExpiresAt).getTime() - now) / 1000),
      );
      return [
        cookie(names.access, pair.accessToken, pair.expiresIn, secure),
        cookie(names.refresh, pair.refreshToken, refreshSeconds, secure),
        cookie(names.mfa, '', 0, secure),
      ];
    },
    clearedSessionCookies(secure) {
      const names = cookieNames(secure);
      return [names.access, names.refresh, names.mfa].map((name) => cookie(name, '', 0, secure));
    },
    mfaCookie(token, expiresIn, secure) {
      return cookie(cookieNames(secure).mfa, token, expiresIn, secure);
    },
  };
}
