import { appLinkPatterns } from '@argus/config';
import type { AppLinkConfig } from '../env';

/** `.well-known` dosyaları: değişirse işletim sistemi bir süre sonra yeniden okur. */
export const APP_LINKS_CACHE = 'public, max-age=3600';

/**
 * iOS universal link dosyası (`apple-app-site-association`, ADR-0072). Yalnızca uygulamanın
 * açtığı sayfalar (ilan, mesajlar, bildirimler) uygulamaya gider. Ekip kimliği yoksa null.
 */
export function appleAppSiteAssociation(config: AppLinkConfig) {
  if (!config.appleTeamId) return null;
  return {
    applinks: {
      details: [
        {
          appIDs: [`${config.appleTeamId}.${config.appId}`],
          components: appLinkPatterns().map((path) => ({ '/': path })),
        },
      ],
    },
  };
}

/**
 * Android App Links doğrulama dosyası (`assetlinks.json`). Hangi yolların açılacağını uygulamanın
 * intent filtresi belirler; bu dosya yalnızca alan adının uygulamaya güvendiğini bildirir.
 */
export function assetLinks(config: AppLinkConfig) {
  if (config.androidFingerprints.length === 0) return null;
  return [
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: config.appId,
        sha256_cert_fingerprints: [...config.androidFingerprints],
      },
    },
  ];
}
