import { EnvValidationError, parseEnv, perMarket } from './env.js';
import { TEST_ENV_SOURCE, testEnv } from '../test-env.js';

describe('parseEnv', () => {
  it('geçerli ortamı varsayılanlarla çözer', () => {
    const env = testEnv();
    expect(env.PORT).toBe(4000);
    expect(env.DEFAULT_MARKET).toBe('TR');
    expect(env.MARKET_HOSTS.get('bg.localhost')).toBe('BG');
    expect(env.CORS_ORIGINS).toEqual([]);
    expect(env.SENTRY_DSN).toBe('');
    expect(env.LOG_PRETTY).toBe(false);
  });

  it('CSV ve boolean değerleri dönüştürür', () => {
    const env = testEnv({ CORS_ORIGINS: 'http://a.test, http://b.test ,', LOG_PRETTY: '1' });
    expect(env.CORS_ORIGINS).toEqual(['http://a.test', 'http://b.test']);
    expect(env.LOG_PRETTY).toBe(true);
  });

  it('TRUST_PROXY: boş, atlama sayısı veya ağ listesi', () => {
    expect(testEnv().TRUST_PROXY).toBe(false);
    expect(testEnv({ TRUST_PROXY: '1' }).TRUST_PROXY).toBe(1);
    expect(testEnv({ TRUST_PROXY: 'loopback, 10.0.0.0/8' }).TRUST_PROXY).toEqual([
      'loopback',
      '10.0.0.0/8',
    ]);
  });

  it('eksik zorunlu değişkenleri listeler ve değerleri sızdırmaz', () => {
    const { DATABASE_URL_BG: _omit, ...rest } = TEST_ENV_SOURCE;
    try {
      parseEnv({ ...rest, S3_SECRET_KEY: 'kisa' });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(EnvValidationError);
      const message = (error as Error).message;
      expect(message).toMatch(/DATABASE_URL_BG/);
      expect(message).toMatch(/S3_SECRET_KEY/);
      expect(message).not.toContain('kisa');
    }
  });

  it('yanlış protokolü reddeder', () => {
    expect(() => testEnv({ DATABASE_URL_TR: 'mysql://x@localhost/db' })).toThrow(/DATABASE_URL_TR/);
  });

  it('anahtar uzunluğunu ve tekrarını denetler', () => {
    expect(() => testEnv({ PII_ENC_KEY_TR: 'a2lzYQ==' })).toThrow(/PII_ENC_KEY_TR/);
    expect(() => testEnv({ PII_HMAC_KEY_BG: TEST_ENV_SOURCE.PII_ENC_KEY_TR })).toThrow(
      /PII_HMAC_KEY_BG: Anahtarlar birbirinden farklı/,
    );
  });

  it('üretimde geliştirme taklitlerini yalnızca açık izinle kabul eder', () => {
    const prod = { NODE_ENV: 'production', CORS_ORIGINS: 'https://argus.com.tr' };
    expect(() => testEnv(prod)).toThrow(/SMS_PROVIDER/);
    expect(() => testEnv(prod)).toThrow(/IDENTITY_PROVIDER_BG/);
    expect(() =>
      testEnv({ ...prod, ALLOW_DEV_PROVIDERS: 'false', BUSINESS_REVIEW_MODE: 'auto' }),
    ).toThrow(/BUSINESS_REVIEW_MODE/);
    // İlan inceleme modu artık market ayarı; ortam değişkeni yalnızca geçersiz kılar.
    expect(() =>
      testEnv({ ...prod, ALLOW_DEV_PROVIDERS: 'false', LISTING_REVIEW_MODE: 'auto' }),
    ).not.toThrow(/LISTING_REVIEW_MODE/);
    expect(testEnv({ ...prod, ALLOW_DEV_PROVIDERS: 'true' }).SMS_PROVIDER).toBe('dev');
    expect(testEnv({ ...prod, ALLOW_DEV_PROVIDERS: 'true' }).IMAGE_SUGGESTER).toBe('dev');
    expect(() => testEnv({ ...prod, PUSH_PROVIDER: 'expo' })).not.toThrow(/PUSH_PROVIDER/);
    expect(testEnv({ PUSH_PROVIDER: 'expo' }).EXPO_ACCESS_TOKEN).toBe('');
  });

  it('deneme girişi yalnızca geliştirme taklitlerine izin verilen kurulumda açılır', () => {
    expect(testEnv().TRIAL_LOGIN_DOMAIN).toBe('');
    expect(() => testEnv({ TRIAL_LOGIN_DOMAIN: 'argus.test' })).toThrow(/TRIAL_LOGIN_DOMAIN/);
    expect(
      testEnv({ TRIAL_LOGIN_DOMAIN: 'argus.test', ALLOW_DEV_PROVIDERS: 'true' }).TRIAL_LOGIN_DOMAIN,
    ).toBe('argus.test');
  });

  it('perMarket market değişkenini seçer', () => {
    const env = testEnv();
    expect(perMarket(env, 'DATABASE_URL', 'BG')).toBe(TEST_ENV_SOURCE.DATABASE_URL_BG);
    expect(perMarket(env, 'PII_ENC_KEY', 'TR')).toHaveLength(32);
  });

  it('hatalı MARKET_HOSTS biçimini reddeder', () => {
    expect(() => testEnv({ MARKET_HOSTS: 'tr.localhost' })).toThrow(/MARKET_HOSTS/);
  });

  it('üretimde CORS_ORIGINS zorunlu', () => {
    expect(() => testEnv({ NODE_ENV: 'production', ALLOW_DEV_PROVIDERS: 'true' })).toThrow(
      /CORS_ORIGINS/,
    );
    expect(
      testEnv({
        NODE_ENV: 'production',
        CORS_ORIGINS: 'https://argus.com.tr',
        ALLOW_DEV_PROVIDERS: 'true',
      }).NODE_ENV,
    ).toBe('production');
  });
});
