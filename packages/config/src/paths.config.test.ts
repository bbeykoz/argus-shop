import { LOCALES } from '@argus/types';
import { describe, expect, it } from 'vitest';
import {
  APP_LINK_PAGES,
  appLinkPatterns,
  intlPathnames,
  LOCALIZED_PATHS,
  localizedUrl,
  matchLocalizedPath,
  reservedSegments,
  safeRedirectUrl,
} from './paths.config.js';

describe('LOCALIZED_PATHS', () => {
  it('her sayfanın her dilde ASCII, küçük harfli ve benzersiz yolu var', () => {
    for (const locale of LOCALES) {
      const paths = Object.values(LOCALIZED_PATHS).map((p) => p[locale]);
      expect(new Set(paths).size).toBe(paths.length);
      for (const path of paths)
        expect(path).toMatch(
          /^(\/([a-z0-9-]+|\[(id|slug|offerId|listingId|session|token|world|code|provider|city|district)\]))+$/,
        );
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

describe('matchLocalizedPath', () => {
  it('localizedUrl ile üretilen her yolu geri çözer', () => {
    for (const locale of LOCALES) {
      for (const [page, paths] of Object.entries(LOCALIZED_PATHS)) {
        const keys = [...paths[locale].matchAll(/\[(\w+)\]/g)].map((m) => m[1]!);
        const params = Object.fromEntries(keys.map((k) => [k, `değer ${k}`]));
        const url = new URL(
          localizedUrl(
            'https://argus.bg',
            locale,
            page as keyof typeof LOCALIZED_PATHS,
            undefined,
            params,
          ),
        );
        expect(matchLocalizedPath(url.pathname)).toEqual({ locale, page, params });
      }
    }
  });

  it('sabit parça önce; tablo dışı, dilsiz ve bozuk yol null', () => {
    expect(matchLocalizedPath('/tr/hesabim/destek/yeni')?.page).toBe('accountSupportNew');
    expect(matchLocalizedPath('/tr/mesajlar/')).toEqual({
      locale: 'tr',
      page: 'messages',
      params: {},
    });
    expect(matchLocalizedPath('/tr/vasita/otomobil')).toBeNull();
    expect(matchLocalizedPath('/mesajlar/abc')).toBeNull();
    expect(matchLocalizedPath('/de/messages')).toBeNull();
    expect(matchLocalizedPath('/en/messages/%E0%A4%A')).toBeNull();
    expect(matchLocalizedPath('/')).toBeNull();
  });
});

describe('appLinkPatterns', () => {
  it('uygulama sayfalarının her dilde kalıbı', () => {
    const patterns = appLinkPatterns();
    expect(patterns).toHaveLength(APP_LINK_PAGES.length * LOCALES.length);
    expect(patterns).toContain('/tr/ilan/*');
    expect(patterns).toContain('/bg/saobshteniya/*');
    expect(patterns).toContain('/en/notifications');
    expect(appLinkPatterns(['bg'])).toEqual([
      '/bg/obyava/*',
      '/bg/saobshteniya',
      '/bg/saobshteniya/*',
      '/bg/izvestiya',
      '/bg/profil/porachki/*',
      '/bg/potrebitel/*',
      '/bg/magazin/*',
      '/bg/profil/obyavi',
    ]);
  });
});

describe('safeRedirectUrl', () => {
  it('yalnızca http(s)', () => {
    expect(safeRedirectUrl('https://pay.example.com/s/1')).toBe('https://pay.example.com/s/1');
    expect(safeRedirectUrl('http://tr.localhost:3000/tr/dev-payment/x')).toBe(
      'http://tr.localhost:3000/tr/dev-payment/x',
    );
    expect(safeRedirectUrl('javascript:alert(1)')).toBeNull();
    expect(safeRedirectUrl('/relative')).toBeNull();
  });
});
