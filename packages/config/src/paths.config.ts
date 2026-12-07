import type { Locale } from '@argus/types';

/**
 * Dile göre çevrilmiş sayfa yolları (Faz 1 kararı). Web yönlendirmesi (next-intl `pathnames`) ve
 * API'nin e-postadaki bağlantıları aynı tablodan okur. Bulgarca yollar resmî transliterasyonla
 * Latin harfe çevrilir (CLAUDE.md 6.2).
 */
export const LOCALIZED_PATHS = {
  register: { tr: '/kayit', bg: '/registratsiya', en: '/register' },
  login: { tr: '/giris', bg: '/vhod', en: '/login' },
  verifyEmail: { tr: '/e-posta-dogrula', bg: '/potvardi-imeyl', en: '/verify-email' },
  forgotPassword: { tr: '/sifremi-unuttum', bg: '/zabravena-parola', en: '/forgot-password' },
  resetPassword: { tr: '/sifre-sifirla', bg: '/nova-parola', en: '/reset-password' },
} as const satisfies Record<string, Record<Locale, `/${string}`>>;

export type LocalizedPage = keyof typeof LOCALIZED_PATHS;

/**
 * Sitedeki bir sayfanın tam adresi: `https://argus.bg/bg/nova-parola#token=...`.
 * Tek kullanımlık tokenlar URL parçasında (`#`) taşınır: sunucuya, loglara ve Referer başlığına
 * gitmez; sayfa onu okuyup API'ye POST eder.
 */
export function localizedUrl(
  baseUrl: string,
  locale: Locale,
  page: LocalizedPage,
  fragment?: Readonly<Record<string, string>>,
): string {
  const url = new URL(`/${locale}${LOCALIZED_PATHS[page][locale]}`, baseUrl);
  if (fragment) url.hash = new URLSearchParams(fragment).toString();
  return url.href;
}
