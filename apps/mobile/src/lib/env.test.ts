import { legalUrl, parseEnv } from './env';

describe('parseEnv', () => {
  it('değer yoksa yerel geliştirme adreslerini kullanır', () => {
    expect(parseEnv({})).toEqual({
      apiUrl: 'http://localhost:4000',
      siteUrls: { TR: 'http://tr.localhost:3000', BG: 'http://bg.localhost:3000' },
    });
  });

  it('sondaki eğik çizgileri atar', () => {
    const env = parseEnv({
      apiUrl: 'https://api.argus.test/',
      siteUrlTr: 'https://argus.com.tr//',
      siteUrlBg: 'https://argus.bg/',
    });
    expect(env).toEqual({
      apiUrl: 'https://api.argus.test',
      siteUrls: { TR: 'https://argus.com.tr', BG: 'https://argus.bg' },
    });
  });
});

describe('legalUrl', () => {
  const env = parseEnv({ siteUrlTr: 'https://argus.com.tr', siteUrlBg: 'https://argus.bg' });

  it('metni marketin sitesinde, dilin yerelleştirilmiş yolunda açar', () => {
    expect(legalUrl(env, 'TR', 'tr', 'TERMS')).toBe('https://argus.com.tr/tr/yasal/terms');
    expect(legalUrl(env, 'BG', 'bg', 'PRIVACY_NOTICE')).toBe(
      'https://argus.bg/bg/pravna-informatsiya/privacy',
    );
    expect(legalUrl(env, 'BG', 'en', 'COOKIE_POLICY')).toBe('https://argus.bg/en/legal/cookies');
  });
});
