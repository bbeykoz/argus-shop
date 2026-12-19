import { describe, expect, it } from 'vitest';
import { serverEnv } from '../env';
import { appleAppSiteAssociation, assetLinks } from './app-links';

const FINGERPRINT = Array.from({ length: 32 }, (_, i) => i.toString(16).padStart(2, '0')).join(':');

describe('uygulama bağlantısı dosyaları', () => {
  it('yapılandırma yoksa ikisi de kapalı', () => {
    const { appLinks } = serverEnv({});
    expect(appLinks).toEqual({
      appId: 'app.argus.mobile',
      appleTeamId: null,
      androidFingerprints: [],
    });
    expect(appleAppSiteAssociation(appLinks)).toBeNull();
    expect(assetLinks(appLinks)).toBeNull();
  });

  it('iOS: ekip kimliğiyle uygulama kimliği ve yalnızca uygulama sayfaları', () => {
    const { appLinks } = serverEnv({ APPLE_TEAM_ID: 'ABCDE12345' });
    const body = appleAppSiteAssociation(appLinks)!;
    const detail = body.applinks.details[0]!;
    expect(detail.appIDs).toEqual(['ABCDE12345.app.argus.mobile']);
    expect(detail.components).toContainEqual({ '/': '/tr/mesajlar/*' });
    expect(detail.components).toContainEqual({ '/': '/bg/obyava/*' });
    expect(detail.components).not.toContainEqual({ '/': '/tr/odeme/*' });
  });

  it('Android: parmak izleri büyük harfe çevrilir; bozuk değer reddedilir', () => {
    const { appLinks } = serverEnv({ ANDROID_CERT_FINGERPRINTS: ` ${FINGERPRINT} ,` });
    expect(assetLinks(appLinks)).toEqual([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: 'app.argus.mobile',
          sha256_cert_fingerprints: [FINGERPRINT.toUpperCase()],
        },
      },
    ]);
    expect(() => serverEnv({ ANDROID_CERT_FINGERPRINTS: 'AA:BB' })).toThrow();
    expect(() => serverEnv({ APPLE_TEAM_ID: 'kisa' })).toThrow();
  });
});
