import { intlPathnames } from '@argus/config';
import { LOCALES } from '@argus/types';
import { defineRouting } from 'next-intl/routing';

/**
 * Dil her zaman URL önekinde: /tr, /bg, /en (SEO ve hreflang için, Faz 3).
 * Varsayılan dil markete göre proxy.ts içinde seçilir; buradaki `defaultLocale` yalnızca
 * market çözülemezse kullanılan son çaredir.
 */
export const routing = defineRouting({
  locales: LOCALES,
  defaultLocale: 'tr',
  localePrefix: 'always',
  // Dile göre çevrilmiş yollar (/tr/kayit, /bg/registratsiya); API e-postalarıyla aynı tablo.
  pathnames: intlPathnames(),
});
