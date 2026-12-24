import { parseEnv } from './env';
import { linkAction, marketOfUrl, platformHosts } from './links';

const ID = '0f8a7c1e-5b6d-4e2f-9a3b-1c2d3e4f5a6b';
const ENV = parseEnv({
  apiUrl: 'https://api.argus.com.tr',
  siteUrlTr: 'https://argus.com.tr',
  siteUrlBg: 'https://argus.bg',
});
const TR_GUEST = { market: 'TR' as const, signedIn: false };
const TR_USER = { market: 'TR' as const, signedIn: true };

describe('bağlantılar', () => {
  it('market alan adları ve bağlantının marketi (alt alan adı dahil)', () => {
    expect(platformHosts(ENV)).toEqual(['argus.com.tr', 'argus.bg']);
    expect(marketOfUrl(new URL('https://www.argus.bg/bg'), ENV)).toBe('BG');
    expect(marketOfUrl(new URL('https://argus.com.tr/tr'), ENV)).toBe('TR');
    expect(marketOfUrl(new URL('https://argus.bg.evil.io'), ENV)).toBeNull();
  });

  it('aynı marketin ilanı uygulamada açılır', () => {
    expect(linkAction(`https://argus.com.tr/tr/ilan/bisiklet-${ID}`, ENV, TR_USER)).toEqual({
      kind: 'app',
      route: `/listing/${ID}`,
      switchTo: null,
    });
  });

  it('diğer marketin ilanı: misafirde market sorulmadan değişir, oturumluda sitede açılır', () => {
    const url = `https://argus.bg/bg/obyava/kolelo-${ID}`;
    expect(linkAction(url, ENV, TR_GUEST)).toEqual({
      kind: 'app',
      route: `/listing/${ID}`,
      switchTo: 'BG',
    });
    expect(linkAction(url, ENV, TR_USER)).toEqual({ kind: 'site', url });
  });

  it('kimliği marketi taşıyan sayfa market değişmeden açılır', () => {
    expect(linkAction('https://argus.bg/bg/saobshteniya/bg_c1', ENV, TR_USER)).toEqual({
      kind: 'app',
      route: '/conversation/bg_c1',
      switchTo: null,
    });
  });

  it('ekranı olmayan sayfa sitede; platform dışı bağlantı uyarıyla; bozuk bağlantı yok sayılır', () => {
    expect(linkAction('https://argus.com.tr/tr/hesabim', ENV, TR_USER)).toEqual({
      kind: 'site',
      url: 'https://argus.com.tr/tr/hesabim',
    });
    expect(linkAction('pay-argus.com/odeme', ENV, TR_USER)).toEqual({
      kind: 'external',
      url: 'https://pay-argus.com/odeme',
      host: 'pay-argus.com',
    });
    expect(linkAction('javascript:alert(1)', ENV, TR_USER)).toBeNull();
  });
});
