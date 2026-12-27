import { AD_SLOT_FORMATS, getMarketConfig } from '@argus/config';
import { describe, expect, it } from 'vitest';
import { serverEnv } from '../env';
import {
  AD_RAILS,
  consentCookie,
  emptyPlaces,
  hasAd,
  isDigitalKey,
  pageSlots,
  parseAdUnits,
  parseConsent,
  popupDue,
  railOf,
  slotSource,
} from './ads';
import { impressionTokens, isAdToken, safeTarget } from './ad-token';

describe('sayfa yerleri', () => {
  it('genel ve dijital sayfalar', () => {
    expect(pageSlots('home', false)).toEqual({
      banners: ['HOME_TOP', 'HOME_LEFT', 'HOME_RIGHT'],
      popup: 'SITE_POPUP',
    });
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

describe('yan bannerlar', () => {
  const none = { direct: {}, network: [], adNetwork: { kind: 'off' }, places: [] } as const;

  it('yerin hangi sayfanın yanında durduğu bilinir; hepsi dikey biçimde', () => {
    expect(railOf('HOME_LEFT')).toBe('home');
    expect(railOf('DIGITAL_RIGHT')).toBe('digital');
    expect(railOf('HOME_TOP')).toBeNull();
    for (const { left, right } of Object.values(AD_RAILS)) {
      expect(AD_SLOT_FORMATS[left].desktop).toBe('SKYSCRAPER');
      expect(AD_SLOT_FORMATS[right].desktop).toBe('SKYSCRAPER');
    }
  });

  it('gösterilecek bir şey yoksa yer açılmaz', () => {
    const item = { token: 't' } as never;
    expect(hasAd(none, 'HOME_LEFT')).toBe(false);
    expect(hasAd({ ...none, direct: { HOME_LEFT: [] } }, 'HOME_LEFT')).toBe(false);
    expect(hasAd({ ...none, direct: { HOME_LEFT: [item] } }, 'HOME_LEFT')).toBe(true);
    const place = emptyPlaces(getMarketConfig('TR'), pageSlots('home', false), none)[1]!;
    expect(hasAd({ ...none, places: [place] }, 'HOME_LEFT')).toBe(true);
    const network = ['DIGITAL_LEFT'] as const;
    const adsense = (units: Record<string, string>) =>
      ({ kind: 'adsense', client: 'ca-pub-1234567890', units }) as const;
    expect(hasAd({ ...none, network }, 'DIGITAL_LEFT')).toBe(false);
    expect(hasAd({ ...none, network, adNetwork: { kind: 'stub' } }, 'DIGITAL_LEFT')).toBe(true);
    expect(hasAd({ ...none, network, adNetwork: adsense({}) }, 'DIGITAL_LEFT')).toBe(false);
    expect(
      hasAd(
        { ...none, network, adNetwork: adsense({ DIGITAL_LEFT: '1234567890' }) },
        'DIGITAL_LEFT',
      ),
    ).toBe(true);
  });
});

describe('boş yerler', () => {
  const config = getMarketConfig('TR');
  const nothing = { direct: {}, network: [], adNetwork: { kind: 'off' } } as const;
  const item = {
    token: 't',
    advertiser: 'a',
    payer: null,
    reasons: [],
    desktop: { url: 'u', alt: '', width: 970, height: 250 },
    mobile: null,
  };

  it('yer boyutu, sahibi ve açılır pencere olduğu bilgisiyle döner', () => {
    expect(emptyPlaces(config, pageSlots('home', false), nothing)).toEqual([
      {
        slot: 'HOME_TOP',
        source: 'DIRECT',
        desktop: { width: 970, height: 250 },
        mobile: { width: 320, height: 100 },
        count: 1,
        popup: false,
      },
      ...['HOME_LEFT', 'HOME_RIGHT'].map((slot) => ({
        slot,
        source: 'DIRECT',
        desktop: { width: 160, height: 600 },
        mobile: null,
        count: 1,
        popup: false,
      })),
      {
        slot: 'SITE_POPUP',
        source: 'DIRECT',
        desktop: { width: 600, height: 500 },
        mobile: { width: 300, height: 250 },
        count: 1,
        popup: true,
      },
    ]);
    const digital = emptyPlaces(config, pageSlots('category', true), nothing);
    expect(digital.filter((p) => p.source === 'NETWORK').map((p) => p.slot)).toEqual([
      'DIGITAL_LEFT',
      'DIGITAL_RIGHT',
    ]);
    expect(digital.map((p) => p.slot)).toEqual([
      'DIGITAL_TOP',
      'DIGITAL_LEFT',
      'DIGITAL_RIGHT',
      'DIGITAL_POPUP',
    ]);
  });

  it('kapalı kare yerler ayarla açılınca yan yana sayısıyla döner', () => {
    const slots = { ...config.ads.slots, DIGITAL_SQUARE_ABOVE: 'DIRECT' as const };
    const open = { ...config, ads: { ...config.ads, slots } };
    const places = emptyPlaces(open, pageSlots('category', true), nothing);
    expect(places.find((p) => p.slot === 'DIGITAL_SQUARE_ABOVE')?.count).toBe(
      config.ads.squareCount,
    );
  });

  it('kampanyalı yer ve markette kapalı yer çizilmez', () => {
    const slots = (value: Parameters<typeof emptyPlaces>[2], market = config) =>
      emptyPlaces(market, pageSlots('home', false), value).map((p) => p.slot);
    expect(slots({ ...nothing, direct: { HOME_TOP: [item] } })).toEqual([
      'HOME_LEFT',
      'HOME_RIGHT',
      'SITE_POPUP',
    ]);
    expect(slots({ ...nothing, direct: { HOME_TOP: [] } })).toContain('HOME_TOP');
    const closed = { ...config, ads: { ...config.ads, slots: { SITE_POPUP: 'DIRECT' as const } } };
    expect(slots(nothing, closed)).toEqual(['SITE_POPUP']);
  });

  it('ağ yeri yalnızca gerçek reklam birimi çizilirken doludur', () => {
    const slots = (value: Parameters<typeof emptyPlaces>[2]) =>
      emptyPlaces(config, { banners: ['LISTING_SIDE'], popup: null }, value).map((p) => p.slot);
    const network = ['LISTING_SIDE'] as const;
    const adsense = (units: Record<string, string>) =>
      ({ kind: 'adsense', client: 'ca-pub-1234567890', units }) as const;
    expect(slots({ direct: {}, network, adNetwork: { kind: 'stub' } })).toEqual(['LISTING_SIDE']);
    expect(slots({ direct: {}, network, adNetwork: adsense({}) })).toEqual(['LISTING_SIDE']);
    expect(
      slots({ direct: {}, network, adNetwork: adsense({ LISTING_SIDE: '1234567890' }) }),
    ).toEqual([]);
    expect(
      slots({ direct: {}, network: [], adNetwork: adsense({ LISTING_SIDE: '1234567890' }) }),
    ).toEqual(['LISTING_SIDE']);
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

  it('yer işaretleri yalnızca açıkça istenince', () => {
    expect(serverEnv({}).adPlaceholders).toBe(false);
    expect(serverEnv({ AD_PLACEHOLDERS: '' }).adPlaceholders).toBe(false);
    expect(serverEnv({ AD_PLACEHOLDERS: 'true' }).adPlaceholders).toBe(true);
    expect(() => serverEnv({ AD_PLACEHOLDERS: 'evet' })).toThrow();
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
