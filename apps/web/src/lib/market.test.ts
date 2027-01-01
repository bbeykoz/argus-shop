import { describe, expect, it } from 'vitest';
import { serverEnv } from '../env';
import { resolveRequestMarket } from './market';

const headers = (values: Record<string, string>) => new Headers(values);

describe('resolveRequestMarket', () => {
  const env = serverEnv({ MARKET_HOSTS: 'tr.localhost=TR,bg.localhost=BG', DEFAULT_MARKET: 'TR' });

  it('Host başlığından marketi bulur', () => {
    expect(resolveRequestMarket(headers({ host: 'bg.localhost:3000' }), env)).toBe('BG');
    expect(resolveRequestMarket(headers({ host: 'tr.localhost:3000' }), env)).toBe('TR');
  });

  it('bilinmeyen host varsayılan markete düşer', () => {
    expect(resolveRequestMarket(headers({ host: 'x.example' }), env)).toBe('TR');
    expect(resolveRequestMarket(headers({}), env)).toBe('TR');
  });

  it('güvenilmeyen X-Forwarded-Host yok sayılır', () => {
    expect(
      resolveRequestMarket(
        headers({ host: 'tr.localhost', 'x-forwarded-host': 'bg.localhost' }),
        env,
      ),
    ).toBe('TR');
  });

  it("Next'in kendi isteğinde (eylem sonrası yönlendirme) ziyaretçinin alan adı geçerli", () => {
    for (const host of ['localhost:3000', '127.0.0.1:3000', '0.0.0.0:3000', '[::1]:3000']) {
      expect(
        resolveRequestMarket(headers({ host, 'x-forwarded-host': 'bg.localhost:3000' }), env),
      ).toBe('BG');
    }
    const local = serverEnv({ MARKET_HOSTS: 'localhost=TR,bg.localhost=BG' });
    expect(
      resolveRequestMarket(
        headers({ host: 'localhost:3000', 'x-forwarded-host': 'bg.localhost:3000' }),
        local,
      ),
    ).toBe('BG');
    expect(
      resolveRequestMarket(
        headers({ host: 'localhost:3000', 'x-forwarded-host': 'x.example' }),
        local,
      ),
    ).toBe('TR');
  });

  it('güvenilen vekil arkasında X-Forwarded-Host kullanılır', () => {
    const trusted = serverEnv({ MARKET_HOSTS: 'argus.bg=BG', TRUST_FORWARDED_HOST: 'true' });
    expect(
      resolveRequestMarket(
        headers({ host: 'web:3000', 'x-forwarded-host': 'argus.bg, proxy' }),
        trusted,
      ),
    ).toBe('BG');
  });
});

describe('serverEnv', () => {
  it('varsayılanları uygular', () => {
    const env = serverEnv({});
    expect(env.defaultMarket).toBe('TR');
    expect(env.marketHosts.get('bg.localhost')).toBe('BG');
    expect(env.trustForwardedHost).toBe(false);
    expect(env.mapStyleUrl).toMatch(/^https:\/\/tiles\.openfreemap\.org\//);
    expect(serverEnv({ MAP_STYLE_URL: '' }).mapStyleUrl).toBeNull();
    expect(() => serverEnv({ MAP_STYLE_URL: 'javascript:alert(1)' })).toThrow();
  });

  it('hatalı değeri reddeder', () => {
    expect(() => serverEnv({ DEFAULT_MARKET: 'DE' })).toThrow();
  });

  it('process.env sonucunu önbelleğe alır', () => {
    expect(serverEnv()).toBe(serverEnv());
  });
});

describe('serverEnv realtimeUrl', () => {
  it('gerçek zamanlı adres sondaki eğik çizgisiz', () => {
    expect(serverEnv({}).realtimeUrl).toBe('http://localhost:4000');
    expect(serverEnv({ REALTIME_PUBLIC_URL: 'https://api.argus.bg/' }).realtimeUrl).toBe(
      'https://api.argus.bg',
    );
  });
});
