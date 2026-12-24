import { router } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from 'react-native';
import { env } from './env';
import { linkAction } from './links';
import { usePreferences } from './preferences';
import { useSession } from './session';

/**
 * Kullanıcı içeriğindeki veya sistemden gelen bağlantıyı açar (ADR-0093). Platform bağlantısı
 * uygulama ekranında (gerekirse market sorulmadan değişir), ekranı olmayan sayfa uygulama içi
 * tarayıcıda; platform dışı bağlantı uyarı onaylanınca açılır (oltalama, CLAUDE.md 1.3).
 */
export function useOpenLink(navigate: 'push' | 'replace' = 'push') {
  const { t } = useTranslation();
  const { market, suggestedMarket, chooseMarket } = usePreferences();
  const { status } = useSession();
  const current = market ?? suggestedMarket;
  const signedIn = status === 'signedIn';
  return useCallback(
    async (raw: string | URL): Promise<'app' | 'site' | 'external' | null> => {
      const action = linkAction(raw, env, { market: current, signedIn });
      if (!action) return null;
      switch (action.kind) {
        case 'app':
          if (action.switchTo) await chooseMarket(action.switchTo);
          router[navigate](action.route as never);
          return 'app';
        case 'site':
          void openBrowserAsync(action.url);
          return 'site';
        case 'external':
          Alert.alert(t('links.externalTitle'), t('links.externalBody', { host: action.host }), [
            { text: t('links.cancel'), style: 'cancel' },
            { text: t('links.open'), onPress: () => void openBrowserAsync(action.url) },
          ]);
          return 'external';
      }
    },
    [chooseMarket, current, navigate, signedIn, t],
  );
}
