import { describe, expect, it } from 'vitest';
import { serverEnv } from '../env';
import { securityHeaders } from './security-headers';

describe('panel securityHeaders', () => {
  it('yerel: görsel kökenleri, çerçeve ve bağlantı kapalı, HSTS yok', () => {
    const env = serverEnv({
      NODE_ENV: 'development',
      STORAGE_PUBLIC_URL: 'http://s3.localhost:9000',
    });
    const { request, response } = securityHeaders(env, 'n0nce');
    const policy = response['Content-Security-Policy']!;
    expect(request['x-nonce']).toBe('n0nce');
    expect(request['content-security-policy']).toBe(policy);
    expect(policy).toContain("img-src 'self' data: blob: http://s3.localhost:9000;");
    expect(policy).toContain("connect-src 'self';");
    expect(policy).toContain("frame-src 'none'");
    expect(response['Strict-Transport-Security']).toBeUndefined();
  });

  it('üretim: rapor modu, CDN kökeni, HSTS', () => {
    const env = serverEnv({
      NODE_ENV: 'production',
      MEDIA_PUBLIC_URL: 'https://cdn.argus.example/m',
      CSP_REPORT_ONLY: 'true',
      CSP_REPORT_URI: 'https://sentry.example/api/1/security/',
    });
    const { response } = securityHeaders(env);
    const policy = response['Content-Security-Policy-Report-Only']!;
    expect(policy).toContain('https://cdn.argus.example');
    expect(policy).toContain('report-uri https://sentry.example/api/1/security/');
    expect(policy).not.toContain("'unsafe-eval'");
    expect(response['Strict-Transport-Security']).toMatch(/^max-age=/);
  });
});
