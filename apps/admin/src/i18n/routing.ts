import { LOCALES } from '@argus/types';
import { defineRouting } from 'next-intl/routing';

/**
 * Dil her zaman adres önekinde: /tr, /bg, /en. Yönetim paneli tek alan adındadır; market
 * dilden sonraki parçadır (`/tr/bg/catalog`: Türkçe arayüz, BG marketi).
 */
export const routing = defineRouting({
  locales: LOCALES,
  defaultLocale: 'tr',
  localePrefix: 'always',
});
