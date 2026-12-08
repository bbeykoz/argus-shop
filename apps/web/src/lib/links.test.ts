import { parseMarketHosts } from '@argus/config';
import { describe, expect, it } from 'vitest';
import { isPlatformUrl, outboundHref, parseOutbound } from './links';

const hosts = [...parseMarketHosts('argus.com.tr=TR,argus.bg=BG').keys()];

describe('parseOutbound', () => {
  it('http/https kabul eder; şemasız yazımı https sayar', () => {
    expect(parseOutbound('https://ornek.com/a')?.toString()).toBe('https://ornek.com/a');
    expect(parseOutbound('ornek.com/a')?.toString()).toBe('https://ornek.com/a');
  });

  it.each([
    'javascript:alert(1)',
    'data:text/html,x',
    'https://user:pass@ornek.com',
    'https://localhost',
    '',
    `https://ornek.com/${'a'.repeat(2100)}`,
  ])('reddeder: %s', (raw) => {
    expect(parseOutbound(raw)).toBeNull();
  });
});

describe('outboundHref', () => {
  it('platform bağlantısı doğrudan, diğerleri ara sayfadan', () => {
    expect(outboundHref('https://www.argus.bg/bg/x', 'bg', hosts)).toBe(
      'https://www.argus.bg/bg/x',
    );
    expect(outboundHref('https://pay-argus.com/x?a=1', 'tr', hosts)).toBe(
      '/tr/dis-baglanti?url=https%3A%2F%2Fpay-argus.com%2Fx%3Fa%3D1',
    );
    expect(outboundHref('javascript:alert(1)', 'tr', hosts)).toBeNull();
  });

  it('benzer alan adı platform sayılmaz', () => {
    expect(isPlatformUrl(new URL('https://argus.com.tr.evil.io'), hosts)).toBe(false);
    expect(isPlatformUrl(new URL('https://fakeargus.bg'), hosts)).toBe(false);
  });
});
