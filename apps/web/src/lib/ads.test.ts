import { getMarketConfig } from '@argus/config';
import { describe, expect, it } from 'vitest';
import { serverEnv } from '../env';
import {
  consentCookie,
  isDigitalKey,
  pageSlots,
  parseAdUnits,
  parseConsent,
  popupDue,
  slotSource,
} from './ads';
import { impressionTokens, isAdToken, safeTarget } from './ad-token';

describe('sayfa yerleri', () => {
  it('genel ve dijital sayfalar', () => {
    expect(pageSlots('home', false)).toEqual({ banners: ['HOME_TOP'], popup: 'SITE_POPUP' });
    expect(pageSlots('category', false)).toEqual({
      banners: ['CATEGORY_TOP'],
      popup: 'SITE_POPUP',
    });
    expect(pageSlots('category', true)).toEqual({
      banners: [
        'DIGITAL_TOP',
        'DIGITAL_LEFT',
        'DIGITAL_RIGHT',
        'DIGITAL_SQUARE_ABOVE',
        'DIGITAL_SQUARE_BELOW',
      ],
      popup: 'DIGITAL_POPUP',
    });
    expect(pageSlots('listing', true)).toEqual({
      banners: ['LISTING_SIDE', 'DIGITAL_LEFT', 'DIGITAL_RIGHT'],
      popup: 'DIGITAL_POPUP',
    });
    expect(pageSlots('listing', false).popup).toBe('SITE_POPUP');
    expect(pageSlots('games', true)).toEqual({ banners: ['GAMES_SPONSORED'], popup: null });
  });

  it('dijital bölüm anahtarı ve yer kaynağı yapılandırmadan', () => {
    expect(isDigitalKey('digital', 'digital')).toBe(true);
    expect(isDigitalKey('digital.epin', 'digital')).toBe(true);
    expect(isDigitalKey('digitalx', 'digital')).toBe(false);
    expect(isDigitalKey(null, 'digital')).toBe(false);
    const config = getMarketConfig('TR');
    expect(slotSource(config, 'LISTING_SIDE')).toBe('NETWORK');
    expect(slotSource(config, 'HOME_TOP')).toBe('DIRECT');
  });
});

describe('çerez tercihi', () => {
  it('sürümlü değer; bozuk veya eski sürüm yok sayılır', () => {
    const cookie = consentCookie({ ads: true }, true);
    expect(cookie).toMatchObject({
      name: '__Host-argus_consent',
      value: 'v1.ads-1',
      options: { httpOnly: true, secure: true, sameSite: 'lax', path: '/' },
    });
    expect(consentCookie({ ads: false }, false).name).toBe('argus_consent');
    expect(parseConsent('v1.ads-1')).toEqual({ ads: true });
    expect(parseConsent('v1.ads-0')).toEqual({ ads: false });
    expect(parseConsent('v0.ads-1')).toBeNull();
    expect(parseConsent('yes')).toBeNull();
    expect(parseConsent(undefined)).toBeNull();
  });
});

describe('reklam ağı ayarı', () => {
  it('birim listesi ve ortam varsayılanları', () => {
    expect(parseAdUnits(' LISTING_SIDE=1234567890 , DIGITAL_LEFT=9876543210,')).toEqual({
      LISTING_SIDE: '1234567890',
      DIGITAL_LEFT: '9876543210',
    });
    expect(() => parseAdUnits('NOPE=1234567890')).toThrow();
    expect(() => parseAdUnits('LISTING_SIDE=abc')).toThrow();
    expect(serverEnv({ NODE_ENV: 'production' }).adNetwork).toEqual({ kind: 'off' });
    expect(serverEnv({ NODE_ENV: 'development' }).adNetwork).toEqual({ kind: 'stub' });
    expect(serverEnv({ AD_NETWORK: 'stub', ADSENSE_CLIENT: '' }).adNetwork).toEqual({
      kind: 'stub',
    });
    expect(
      serverEnv({
        AD_NETWORK: 'adsense',
        ADSENSE_CLIENT: 'ca-pub-1234567890123456',
        ADSENSE_UNITS: 'LISTING_SIDE=1234567890',
      }).adNetwork,
    ).toEqual({
      kind: 'adsense',
      client: 'ca-pub-1234567890123456',
      units: { LISTING_SIDE: '1234567890' },
    });
    expect(() => serverEnv({ AD_NETWORK: 'adsense' })).toThrow();
  });
});

describe('pop-up sıklığı', () => {
  it('son gösterimden süre geçince', () => {
    const now = Date.UTC(2027, 0, 2, 12);
    expect(popupDue(null, now, 24)).toBe(true);
    expect(popupDue('bozuk', now, 24)).toBe(true);
    expect(popupDue(String(now - 23 * 3_600_000), now, 24)).toBe(false);
    expect(popupDue(String(now - 24 * 3_600_000), now, 24)).toBe(true);
  });
});

describe('jeton ve hedef', () => {
  const token = `${'a'.repeat(120)}.${'b'.repeat(43)}`;
  it('jeton biçimi ve gösterim gövdesi', () => {
    expect(isAdToken(token)).toBe(true);
    expect(isAdToken('a.b')).toBe(false);
    expect(isAdToken(`${token}/x`)).toBe(false);
    expect(impressionTokens({ tokens: [token, token] })).toEqual([token]);
    expect(impressionTokens({ tokens: [] })).toBeNull();
    expect(impressionTokens({ tokens: Array.from({ length: 11 }, () => token) })).toBeNull();
    expect(impressionTokens({ tokens: ['x'] })).toBeNull();
    expect(impressionTokens('x')).toBeNull();
  });

  it('yalnızca https hedef', () => {
    expect(safeTarget('https://reklam.example/a?b=1')).toBe('https://reklam.example/a?b=1');
    expect(safeTarget('http://reklam.example')).toBeNull();
    expect(safeTarget('javascript:alert(1)')).toBeNull();
    expect(safeTarget('https://u:p@reklam.example')).toBeNull();
    expect(safeTarget(42)).toBeNull();
  });
});
