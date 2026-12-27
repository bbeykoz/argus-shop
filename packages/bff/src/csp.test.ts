import { describe, expect, it } from 'vitest';
import {
  AD_NETWORK_ORIGINS,
  contentSecurityPolicy,
  cspHeaderName,
  newNonce,
  originOf,
  STRICT_TRANSPORT_SECURITY,
  withWebSocket,
} from './csp.js';

const directives = (policy: string) =>
  new Map(
    policy.split('; ').map((part) => {
      const [name, ...values] = part.split(' ');
      return [name!, values] as const;
    }),
  );

describe('contentSecurityPolicy', () => {
  const base = { nonce: 'abc', development: false, https: true, ads: false };

  it('nonce ve strict-dynamic ile betik; çerçeve, nesne ve gömülme kapalı', () => {
    const policy = directives(contentSecurityPolicy(base));
    expect(policy.get('script-src')).toEqual([
      "'self'",
      "'nonce-abc'",
      "'strict-dynamic'",
      'https:',
      "'unsafe-inline'",
    ]);
    expect(policy.get('default-src')).toEqual(["'self'"]);
    expect(policy.get('frame-src')).toEqual(["'none'"]);
    expect(policy.get('frame-ancestors')).toEqual(["'none'"]);
    expect(policy.get('object-src')).toEqual(["'none'"]);
    expect(policy.get('base-uri')).toEqual(["'self'"]);
    expect(policy.get('form-action')).toEqual(["'self'"]);
    expect(policy.has('upgrade-insecure-requests')).toBe(true);
    expect(policy.has('report-uri')).toBe(false);
  });

  it('kökenler yapılandırmadan; yol ve geçersiz değer atılır, tekrar yok', () => {
    const policy = directives(
      contentSecurityPolicy({
        ...base,
        https: false,
        sources: {
          images: ['https://cdn.argus.test/media/x', 'https://cdn.argus.test', null, 'bozuk', ''],
          connect: [...withWebSocket('https://api.argus.test/'), 'https://tiles.example/style'],
          forms: ['https://pay.example/checkout', undefined],
        },
        reportUri: 'https://sentry.example/api/1/security/',
      }),
    );
    expect(policy.get('img-src')).toEqual(["'self'", 'data:', 'blob:', 'https://cdn.argus.test']);
    expect(policy.get('media-src')).toEqual(["'self'", 'blob:', 'https://cdn.argus.test']);
    expect(policy.get('connect-src')).toEqual([
      "'self'",
      'https://api.argus.test',
      'wss://api.argus.test',
      'https://tiles.example',
    ]);
    expect(policy.get('form-action')).toEqual(["'self'", 'https://pay.example']);
    expect(policy.get('report-uri')).toEqual(['https://sentry.example/api/1/security/']);
    expect(policy.has('upgrade-insecure-requests')).toBe(false);
  });

  it('geliştirmede eval; reklam ağı açıkken kökenleri', () => {
    const policy = directives(contentSecurityPolicy({ ...base, development: true, ads: true }));
    expect(policy.get('script-src')).toContain("'unsafe-eval'");
    expect(policy.get('frame-src')).toEqual([...AD_NETWORK_ORIGINS.frames]);
    expect(policy.get('img-src')).toEqual(expect.arrayContaining([...AD_NETWORK_ORIGINS.images]));
    expect(policy.get('connect-src')).toEqual(
      expect.arrayContaining([...AD_NETWORK_ORIGINS.connect]),
    );
  });
});

describe('yardımcılar', () => {
  it('köken, WebSocket karşılığı ve başlık adı', () => {
    expect(originOf('http://s3.localhost:9000/argus-media')).toBe('http://s3.localhost:9000');
    expect(originOf('javascript:alert(1)')).toBeNull();
    expect(withWebSocket('http://localhost:4000')).toEqual([
      'http://localhost:4000',
      'ws://localhost:4000',
    ]);
    expect(withWebSocket('')).toEqual([]);
    expect(cspHeaderName(false)).toBe('Content-Security-Policy');
    expect(cspHeaderName(true)).toBe('Content-Security-Policy-Report-Only');
    expect(STRICT_TRANSPORT_SECURITY).toMatch(/^max-age=63072000; includeSubDomains$/);
  });

  it('nonce her istekte farklı ve 128 bit', () => {
    const a = newNonce();
    expect(a).not.toBe(newNonce());
    expect(atob(a)).toHaveLength(16);
  });
});
