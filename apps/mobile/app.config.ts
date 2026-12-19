import { appLinkPatterns } from '@argus/config';
import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * `app.json` üzerine ortama bağlı ayarlar (ADR-0074):
 * - Alan adı bağlantıları: site adresleri (`EXPO_PUBLIC_SITE_URL_*`) https ise iOS
 *   `associatedDomains` ve Android doğrulanmış `intentFilters`; yollar `appLinkPatterns()`.
 * - Push: `expo-notifications` eklentisi ve EAS proje kimliği (`EAS_PROJECT_ID`, 9j).
 */
const httpsHosts = [process.env.EXPO_PUBLIC_SITE_URL_TR, process.env.EXPO_PUBLIC_SITE_URL_BG]
  .filter((url): url is string => Boolean(url))
  .map((url) => new URL(url))
  .filter((url) => url.protocol === 'https:')
  .map((url) => url.host);

const hosts = [...new Set(httpsHosts)];
const pathPatterns = appLinkPatterns().map((pattern) => pattern.replace(/\*/g, '.*'));
const projectId = process.env.EAS_PROJECT_ID;

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...(config as ExpoConfig),
  ios: {
    ...config.ios,
    ...(hosts.length > 0 ? { associatedDomains: hosts.map((host) => `applinks:${host}`) } : {}),
  },
  android: {
    ...config.android,
    ...(hosts.length > 0
      ? {
          intentFilters: [
            {
              action: 'VIEW',
              autoVerify: true,
              data: hosts.flatMap((host) =>
                pathPatterns.map((pathPattern) => ({ scheme: 'https', host, pathPattern })),
              ),
              category: ['BROWSABLE', 'DEFAULT'],
            },
          ],
        }
      : {}),
  },
  plugins: [...(config.plugins ?? []), ['expo-notifications', { color: '#14284b' }]],
  extra: {
    ...config.extra,
    ...(projectId ? { eas: { projectId } } : {}),
  },
});
