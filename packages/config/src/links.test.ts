import { describe, expect, it } from 'vitest';
import { externalLinkPath, isPlatformUrl, messageParts, parseOutbound } from './links.js';

const hosts = ['argus.com.tr', 'argus.bg'];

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

describe('platform bağlantısı', () => {
  it('alt alan adı platform; benzer alan adı değil', () => {
    expect(isPlatformUrl(new URL('https://www.argus.bg/bg/x'), hosts)).toBe(true);
    expect(isPlatformUrl(new URL('https://argus.com.tr.evil.io'), hosts)).toBe(false);
    expect(isPlatformUrl(new URL('https://fakeargus.bg'), hosts)).toBe(false);
  });

  it('dış bağlantı uyarı sayfası dilin yolunda', () => {
    expect(externalLinkPath(new URL('https://pay-argus.com/x?a=1'), 'tr')).toBe(
      '/tr/dis-baglanti?url=https%3A%2F%2Fpay-argus.com%2Fx%3Fa%3D1',
    );
  });
});

describe('messageParts', () => {
  it('bağlantılar ayrılır; sondaki noktalama dışarıda kalır', () => {
    const parts = messageParts('Bak: https://argus.com.tr/tr/ilan/x, sonra pay-argus.com/abc.');
    expect(parts.map((p) => (p.type === 'link' ? [p.text, p.url.toString()] : p.text))).toEqual([
      'Bak: ',
      ['https://argus.com.tr/tr/ilan/x', 'https://argus.com.tr/tr/ilan/x'],
      ', sonra ',
      ['pay-argus.com/abc', 'https://pay-argus.com/abc'],
      '.',
    ]);
  });

  it('sondaki uzun noktalama dizisi doğrusal sürede atılır', () => {
    const tail = '!'.repeat(50_000);
    const started = Date.now();
    const parts = messageParts(`ornek.com/a${tail}`);
    expect(Date.now() - started).toBeLessThan(1000);
    expect(parts[0]).toMatchObject({ type: 'link', text: 'ornek.com/a' });
    expect(parts[1]).toEqual({ type: 'text', text: tail });
  });

  it('bağlantısız metin tek parça; bozuk bağlantı düz metin', () => {
    expect(messageParts('1.250 TL son fiyat')).toEqual([
      { type: 'text', text: '1.250 TL son fiyat' },
    ]);
    expect(messageParts('javascript:alert(1)')).toEqual([
      { type: 'text', text: 'javascript:alert(1)' },
    ]);
  });
});
