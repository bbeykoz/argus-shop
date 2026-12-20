import { describe, expect, it } from 'vitest';
import { clientIp, isIpAddress, needsRefresh, tokenExpiry } from './request-info.js';

const headers = (value?: string) => ({
  get: (name: string) => (name === 'x-forwarded-for' ? (value ?? null) : null),
});

function jwt(payload: unknown): string {
  return `h.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.s`;
}

describe('clientIp', () => {
  it('başlık yoksa unknown', () => {
    expect(clientIp(headers(), 0)).toBe('unknown');
    expect(clientIp(headers(' , '), 1)).toBe('unknown');
  });

  it('vekil yokken Next’in eklediği son değer', () => {
    expect(clientIp(headers('1.1.1.1'), 0)).toBe('1.1.1.1');
    // İstemcinin uydurduğu soldaki değer yok sayılır.
    expect(clientIp(headers('6.6.6.6, 1.1.1.1'), 0)).toBe('1.1.1.1');
  });

  it('güvenilen vekil sayısı kadar sağdan okur', () => {
    expect(clientIp(headers('6.6.6.6, 1.1.1.1, 10.0.0.2'), 2)).toBe('1.1.1.1');
    expect(clientIp(headers('1.1.1.1'), 3)).toBe('1.1.1.1');
  });

  describe('kenar vekil başlığı (Cloudflare)', () => {
    const cloudflare = (edge: string | null, forwarded = '6.6.6.6, 1.1.1.1') => ({
      get: (name: string) =>
        name === 'cf-connecting-ip' ? edge : name === 'x-forwarded-for' ? forwarded : null,
    });

    it('ayarlıysa başlıktaki tek IP (IPv4 ve IPv6)', () => {
      expect(clientIp(cloudflare('203.0.113.7'), 1, 'cf-connecting-ip')).toBe('203.0.113.7');
      expect(clientIp(cloudflare(' 2001:db8::1 '), 1, 'cf-connecting-ip')).toBe('2001:db8::1');
    });

    it('başlık yok veya geçersizse X-Forwarded-For kuralına döner', () => {
      expect(clientIp(cloudflare(null), 1, 'cf-connecting-ip')).toBe('1.1.1.1');
      expect(clientIp(cloudflare('1.2.3.4, 5.6.7.8'), 1, 'cf-connecting-ip')).toBe('1.1.1.1');
      expect(clientIp(cloudflare('not-an-ip'), 1, 'cf-connecting-ip')).toBe('1.1.1.1');
    });

    it('ayarlı değilse başlık yok sayılır (uydurulabilir)', () => {
      expect(clientIp(cloudflare('203.0.113.7'), 1)).toBe('1.1.1.1');
    });
  });
});

describe('isIpAddress', () => {
  it('IPv4 ve IPv6 kabul, diğerleri ret', () => {
    for (const ip of ['203.0.113.7', '0.0.0.0', '2001:db8::1', '::1', '::ffff:192.0.2.1']) {
      expect(isIpAddress(ip)).toBe(true);
    }
    for (const value of [
      '256.1.1.1',
      '1.2.3',
      '01.2.3.4',
      'example.com',
      '1.2.3.4, 5.6.7.8',
      '2001:db8::1/64',
      ':::',
      'fe80::1%eth0',
      '',
    ]) {
      expect(isIpAddress(value)).toBe(false);
    }
  });
});

describe('tokenExpiry / needsRefresh', () => {
  it('exp değerini okur; bozuk tokenda undefined', () => {
    expect(tokenExpiry(jwt({ exp: 100 }))).toBe(100);
    expect(tokenExpiry(jwt({ exp: 'x' }))).toBeUndefined();
    expect(tokenExpiry('a.!!!.b')).toBeUndefined();
    expect(tokenExpiry('tek-parca')).toBeUndefined();
    expect(tokenExpiry(undefined)).toBeUndefined();
  });

  it('yoksa veya pay içinde doluyorsa yenilenir', () => {
    expect(needsRefresh(undefined, 0)).toBe(true);
    expect(needsRefresh(jwt({ exp: 1000 }), 960_000)).toBe(false);
    expect(needsRefresh(jwt({ exp: 1000 }), 975_000)).toBe(true);
    expect(needsRefresh(jwt({ exp: 1000 }), 999_000, 0)).toBe(false);
  });
});
