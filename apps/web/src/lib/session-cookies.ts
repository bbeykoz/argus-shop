/** Oturum çerezlerinin adları ve ayarları (BFF, ADR-0006 / ADR-0009). */
export interface CookieNames {
  readonly access: string;
  readonly refresh: string;
  readonly mfa: string;
}

export function cookieNames(secure: boolean): CookieNames {
  // `__Host-` öneki: yalnızca HTTPS, alan adı belirtilemez, yol `/` (alt alan adı saldırılarına karşı).
  const prefix = secure ? '__Host-' : '';
  return {
    access: `${prefix}argus_at`,
    refresh: `${prefix}argus_rt`,
    mfa: `${prefix}argus_mfa`,
  };
}

export interface TokenPair {
  readonly accessToken: string;
  readonly expiresIn: number;
  readonly refreshToken: string;
  readonly refreshTokenExpiresAt: string;
}

export interface CookieToSet {
  readonly name: string;
  readonly value: string;
  readonly options: {
    readonly httpOnly: true;
    readonly secure: boolean;
    readonly sameSite: 'lax';
    readonly path: '/';
    readonly maxAge: number;
  };
}

function cookie(name: string, value: string, maxAge: number, secure: boolean): CookieToSet {
  return { name, value, options: { httpOnly: true, secure, sameSite: 'lax', path: '/', maxAge } };
}

/** Token çiftinden yazılacak çerezler. Tarayıcı JavaScript'i tokenları okuyamaz (httpOnly). */
export function sessionCookies(pair: TokenPair, secure: boolean, now = Date.now()): CookieToSet[] {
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
}

export function clearedSessionCookies(secure: boolean): CookieToSet[] {
  const names = cookieNames(secure);
  return [names.access, names.refresh, names.mfa].map((name) => cookie(name, '', 0, secure));
}

export function mfaCookie(token: string, expiresIn: number, secure: boolean): CookieToSet {
  return cookie(cookieNames(secure).mfa, token, expiresIn, secure);
}
