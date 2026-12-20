import { describe, expect, it } from 'vitest';
import { serverEnv } from '../env';
import { NONCE_HEADER, securityHeaders } from './security-headers';

const directive = (policy: string, name: string) =>
  policy
    .split('; ')
    .find((part) => part.startsWith(`${name} `))
    ?.split(' ')
    .slice(1);

describe('securityHeaders', () => {
  it('geliştirme: nonce, eval, yerel kökenler; HSTS yok', () => {
    const env = serverEnv({
      NODE_ENV: 'development',
      STORAGE_PUBLIC_URL: 'http://s3.localhost:9000',
      REALTIME_PUBLIC_URL: 'http://localhost:4000',
    });
    const headers = securityHeaders(env, 'n0nce');
    const policy = headers.response['Content-Security-Policy']!;
    expect(headers.request[NONCE_HEADER]).toBe('n0nce');
    expect(headers.request['content-security-policy']).toBe(policy);
    expect(directive(policy, 'script-src')).toEqual(
      expect.arrayContaining(["'nonce-n0nce'", "'strict-dynamic'", "'unsafe-eval'"]),
    );
    expect(directive(policy, 'img-src')).toContain('http://s3.localhost:9000');
    expect(directive(policy, 'connect-src')).toEqual([
      "'self'",
      'http://localhost:4000',
      'ws://localhost:4000',
      'https://tiles.openfreemap.org',
    ]);
    // Geliştirmede reklam yeri gri kutu: reklam ağı kökeni yok.
    expect(directive(policy, 'frame-src')).toEqual(["'none'"]);
    expect(headers.response['Strict-Transport-Security']).toBeUndefined();
  });

  it('üretim: HTTPS, CDN, ödeme kökeni, reklam ağı, rapor modu ve HSTS', () => {
    const env = serverEnv({
      NODE_ENV: 'production',
      MEDIA_PUBLIC_URL: 'https://cdn.argus.example/media',
      STORAGE_PUBLIC_URL: 'https://acc.r2.cloudflarestorage.com',
      REALTIME_PUBLIC_URL: 'https://api.argus.example',
      PAYMENT_ORIGINS: 'https://pay.example/3d, https://bank.example',
      AD_NETWORK: 'adsense',
      ADSENSE_CLIENT: 'ca-pub-1234567890123456',
      CSP_REPORT_ONLY: 'true',
      CSP_REPORT_URI: 'https://sentry.example/api/1/security/',
      MAP_STYLE_URL: '',
    });
    const headers = securityHeaders(env);
    const policy = headers.response['Content-Security-Policy-Report-Only']!;
    expect(headers.response['Content-Security-Policy']).toBeUndefined();
    expect(headers.response['Strict-Transport-Security']).toMatch(/^max-age=/);
    expect(directive(policy, 'script-src')).not.toContain("'unsafe-eval'");
    expect(directive(policy, 'img-src')).toEqual(
      expect.arrayContaining(['https://cdn.argus.example', 'https://acc.r2.cloudflarestorage.com']),
    );
    expect(directive(policy, 'connect-src')).toEqual(
      expect.arrayContaining(['https://api.argus.example', 'wss://api.argus.example']),
    );
    expect(directive(policy, 'form-action')).toEqual([
      "'self'",
      'https://pay.example',
      'https://bank.example',
    ]);
    expect(directive(policy, 'frame-src')).toContain('https://googleads.g.doubleclick.net');
    expect(directive(policy, 'report-uri')).toEqual(['https://sentry.example/api/1/security/']);
    expect(policy).toContain('upgrade-insecure-requests');
    expect(headers.nonce).toMatch(/^[A-Za-z0-9+/]{22}==$/);
  });

  it('geçersiz ödeme kökeni açılışı durdurur', () => {
    expect(() => serverEnv({ PAYMENT_ORIGINS: 'ftp://pay.example' })).toThrow('Geçersiz köken');
  });
});
