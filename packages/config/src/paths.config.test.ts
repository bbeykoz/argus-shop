import { LOCALES } from '@argus/types';
import { describe, expect, it } from 'vitest';
import { intlPathnames, LOCALIZED_PATHS, localizedUrl, reservedSegments } from './paths.config.js';

describe('LOCALIZED_PATHS', () => {
  it('her sayfanın her dilde ASCII, küçük harfli ve benzersiz yolu var', () => {
    for (const locale of LOCALES) {
      const paths = Object.values(LOCALIZED_PATHS).map((p) => p[locale]);
      expect(new Set(paths).size).toBe(paths.length);
      for (const path of paths)
        expect(path).toMatch(/^(\/([a-z0-9-]+|\[(id|slug|offerId|listingId|session)\]))+$/);
    }
  });
});

describe('localizedUrl', () => {
  it('dil önekli yolu ve URL parçasını üretir', () => {
    expect(
      localizedUrl('http://bg.localhost:3000/ignored', 'bg', 'resetPassword', { token: 'bg.a+b' }),
    ).toBe('http://bg.localhost:3000/bg/nova-parola#token=bg.a%2Bb');
    expect(localizedUrl('https://argus.com.tr', 'tr', 'login')).toBe(
      'https://argus.com.tr/tr/giris',
    );
    expect(localizedUrl('https://argus.bg', 'bg', 'listing', undefined, { slug: 'kolelo-1' })).toBe(
      'https://argus.bg/bg/obyava/kolelo-1',
    );
    expect(() => localizedUrl('https://argus.bg', 'bg', 'listing')).toThrow(RangeError);
  });
});

describe('intlPathnames', () => {
  it('iç yol İngilizce yol, kök dahil', () => {
    const table = intlPathnames();
    expect(table['/']).toEqual({ tr: '/', bg: '/', en: '/' });
    expect(table['/account/privacy']).toEqual({
      tr: '/hesabim/gizlilik',
      bg: '/profil/poveritelnost',
      en: '/account/privacy',
    });
    expect(table['/user/[id]']?.bg).toBe('/potrebitel/[id]');
    expect(table['/search']).toEqual({ tr: '/arama', bg: '/tarsene', en: '/search' });
    expect(table['/[...path]']).toEqual({ tr: '/[...path]', bg: '/[...path]', en: '/[...path]' });
  });
});

describe('reservedSegments', () => {
  it('sabit sayfaların ilk yol parçaları (kök kategori adresi bunlarla çakışamaz)', () => {
    expect(reservedSegments('tr')).toEqual(
      expect.arrayContaining(['arama', 'ilan', 'kategori', 'hesabim', 'giris', 'ilan-ver']),
    );
    expect(reservedSegments('bg')).toContain('tarsene');
    expect(new Set(reservedSegments('en')).size).toBe(reservedSegments('en').length);
  });
});
