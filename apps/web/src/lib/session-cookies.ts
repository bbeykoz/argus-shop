import { sessionCookieKit } from '@argus/bff';

/** Web oturum çerezleri (`argus_*`). Ayarlar `@argus/bff` içinde (ADR-0017). */
export const { cookieNames, sessionCookies, clearedSessionCookies, mfaCookie } = sessionCookieKit({
  prefix: 'argus',
  sameSite: 'lax',
});
