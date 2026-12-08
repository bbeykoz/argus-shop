import { describe, expect, it } from 'vitest';
import { clientIp, needsRefresh, tokenExpiry } from './request-info.js';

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
