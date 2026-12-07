import { negotiateLocale } from '@argus/config';
import { getMessages } from '@argus/i18n';
import { LOCALES, type Locale, type Market } from '@argus/types';
import { getLocales } from 'expo-localization';
import i18n from 'i18next';
import ICU from 'i18next-icu';
import { initReactI18next } from 'react-i18next';

/**
 * Mobil i18n: web ile aynı çeviri dosyaları, ICU MessageFormat sözdizimi (i18next-icu).
 * Market şimdilik sabit TR; Faz 1'de kullanıcının kayıtlı marketinden okunacak.
 */
export const DEFAULT_MARKET: Market = 'TR';

export function deviceLocale(market: Market): Locale {
  const tags = getLocales().map((l) => l.languageTag);
  return negotiateLocale(market, tags);
}

const resources = Object.fromEntries(LOCALES.map((l) => [l, getMessages(l)]));

void i18n
  .use(ICU)
  .use(initReactI18next)
  .init({
    resources,
    lng: deviceLocale(DEFAULT_MARKET),
    fallbackLng: false,
    supportedLngs: [...LOCALES],
    defaultNS: 'common',
    ns: ['common', 'listing', 'payment', 'legal'],
    interpolation: { escapeValue: false },
    returnNull: false,
  });

export default i18n;
