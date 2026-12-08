import { sessionCookieKit } from '@argus/bff';

/**
 * Yönetim paneli oturum çerezleri (`argus_admin_*`, ADR-0017). Web çerezlerinden ayrıdır:
 * aynı tarayıcıda site oturumu panele, panel oturumu siteye taşınmaz. `strict`: başka siteden
 * gelen hiçbir istek panel oturumunu taşımaz.
 */
export const { cookieNames, sessionCookies, clearedSessionCookies, mfaCookie } = sessionCookieKit({
  prefix: 'argus_admin',
  sameSite: 'strict',
});
