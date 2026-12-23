import { describe, expect, it } from 'vitest';
import { linkSegments } from './messaging';

describe('linkSegments', () => {
  const hosts = ['argus.com.tr', 'argus.bg'];

  it('dış bağlantı uyarı sayfasından, platform bağlantısı doğrudan', () => {
    expect(
      linkSegments('Bak: https://argus.com.tr/tr/ilan/x, sonra pay-argus.com/abc.', 'tr', hosts),
    ).toEqual([
      { type: 'text', text: 'Bak: ' },
      {
        type: 'link',
        text: 'https://argus.com.tr/tr/ilan/x',
        href: 'https://argus.com.tr/tr/ilan/x',
        external: false,
      },
      { type: 'text', text: ', sonra ' },
      {
        type: 'link',
        text: 'pay-argus.com/abc',
        href: '/tr/dis-baglanti?url=https%3A%2F%2Fpay-argus.com%2Fabc',
        external: true,
      },
      { type: 'text', text: '.' },
    ]);
  });

  it('bağlantısız metin tek parça; bozuk bağlantı düz metin', () => {
    expect(linkSegments('1.250 TL son fiyat', 'tr', hosts)).toEqual([
      { type: 'text', text: '1.250 TL son fiyat' },
    ]);
    expect(linkSegments('javascript:alert(1)', 'bg', hosts)).toEqual([
      { type: 'text', text: 'javascript:alert(1)' },
    ]);
  });
});
