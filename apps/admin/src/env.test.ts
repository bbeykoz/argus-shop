import { describe, expect, it } from 'vitest';
import { serverEnv } from './env';

describe('ortam değişkenleri', () => {
  it('varsayılanlar; üretimde güvenli çerez', () => {
    expect(serverEnv({})).toMatchObject({
      apiUrl: 'http://localhost:4000',
      defaultMarket: 'TR',
      cookieSecure: false,
      trustedProxyHops: 0,
    });
    expect(serverEnv({ NODE_ENV: 'production' }).cookieSecure).toBe(true);
    expect(serverEnv({ NODE_ENV: 'production', COOKIE_SECURE: 'false' }).cookieSecure).toBe(false);
  });

  it('adreslerin sonundaki eğik çizgi atılır; geçersiz değer reddedilir', () => {
    const env = serverEnv({
      API_INTERNAL_URL: 'http://api:4000/',
      APP_BASE_URL_BG: 'https://a.bg/',
    });
    expect(env.apiUrl).toBe('http://api:4000');
    expect(env.siteUrls.BG).toBe('https://a.bg');
    expect(() => serverEnv({ DEFAULT_MARKET: 'DE' })).toThrow();
  });

  it('deneme girişi varsayılan olarak kapalı', () => {
    expect(serverEnv({}).trialLoginDomain).toBeNull();
    expect(serverEnv({ TRIAL_LOGIN_DOMAIN: 'argus.test' }).trialLoginDomain).toBe('argus.test');
  });

  it('process.env önbelleğe alınır', () => {
    expect(serverEnv()).toBe(serverEnv());
  });
});
