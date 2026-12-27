import { getMessages } from '@argus/i18n';
import { LOCALES } from '@argus/types';
import { getLocales } from 'expo-localization';
import i18n from 'i18next';
import ICU from 'i18next-icu';
import { initReactI18next } from 'react-i18next';
import { resolveLocale, suggestMarket } from './lib/market';

/**
 * Mobil i18n: web ile aynı çeviri dosyaları, ICU MessageFormat sözdizimi (i18next-icu).
 * Mobil ekran metinleri `mobile` ad alanında; market ve kayıtlı dil tercihi açılışta
 * `PreferencesProvider` tarafından uygulanır.
 */
export function deviceLocaleTags(): string[] {
  return getLocales().map((l) => l.languageTag);
}

export function deviceRegions(): (string | null)[] {
  return getLocales().map((l) => l.regionCode);
}

const resources = Object.fromEntries(LOCALES.map((l) => [l, getMessages(l)]));

void i18n
  .use(ICU)
  .use(initReactI18next)
  .init({
    resources,
    lng: resolveLocale(suggestMarket(deviceRegions()), null, deviceLocaleTags()),
    fallbackLng: false,
    supportedLngs: [...LOCALES],
    defaultNS: 'mobile',
    ns: [
      'mobile',
      'common',
      'legal',
      'messaging',
      'payment',
      'notifications',
      'profile',
      'listing',
      'review',
    ],
    interpolation: { escapeValue: false },
    returnNull: false,
  });

export default i18n;
