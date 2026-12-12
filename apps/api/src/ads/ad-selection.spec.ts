import {
  candidate,
  categoryMatches,
  creativeFor,
  pickAds,
  type AdContext,
  type LiveCampaign,
  type LiveCreative,
} from './ad-selection.js';

const NOW = new Date('2027-01-20T12:00:00Z');
const creative = (id: string, format: LiveCreative['format'], locale: string | null = null) => ({
  id,
  format,
  locale,
  imageKey: `public/ads/tr/${id}.webp`,
  alt: id,
});
const campaign = (id: string, overrides: Partial<LiveCampaign> = {}): LiveCampaign => ({
  id,
  advertiser: `Reklamveren ${id}`,
  payer: null,
  weight: 1,
  startsAt: new Date('2027-01-01T00:00:00Z'),
  endsAt: new Date('2027-02-01T00:00:00Z'),
  impressionCap: null,
  impressions: 0,
  slots: ['HOME_TOP', 'DIGITAL_SQUARE_ABOVE'],
  categoryKeys: [],
  locales: [],
  creatives: [
    creative(`${id}-b`, 'BILLBOARD'),
    creative(`${id}-m`, 'MOBILE_BANNER'),
    creative(`${id}-r`, 'MEDIUM_RECTANGLE'),
  ],
  ...overrides,
});
const context = (overrides: Partial<AdContext> = {}): AdContext => ({
  slot: 'HOME_TOP',
  locale: 'tr',
  categoryKey: null,
  now: NOW,
  ...overrides,
});

describe('reklam seçimi', () => {
  it('kategori: boşsa her sayfa; hedef kategori ve alt kategorileri', () => {
    expect(categoryMatches([], null)).toBe(true);
    expect(categoryMatches(['vehicles'], 'vehicles.cars')).toBe(true);
    expect(categoryMatches(['vehicles'], 'vehicles')).toBe(true);
    expect(categoryMatches(['vehicles'], 'vehiclesx')).toBe(false);
    expect(categoryMatches(['vehicles'], null)).toBe(false);
  });

  it('görsel: önce sayfanın dili, sonra dilsiz', () => {
    const list = [creative('a', 'BILLBOARD'), creative('b', 'BILLBOARD', 'bg')];
    expect(creativeFor(list, 'BILLBOARD', 'bg')?.id).toBe('b');
    expect(creativeFor(list, 'BILLBOARD', 'tr')?.id).toBe('a');
    expect(creativeFor([creative('c', 'BILLBOARD', 'bg')], 'BILLBOARD', 'tr')).toBeNull();
  });

  it('uymayan kampanya elenir: yer, dönem, tavan, dil, kategori, görsel', () => {
    expect(candidate(campaign('a'), context())?.reasons).toEqual(['PLACEMENT']);
    expect(candidate(campaign('a'), context({ slot: 'CATEGORY_TOP' }))).toBeNull();
    expect(candidate(campaign('a', { startsAt: new Date('2027-01-21') }), context())).toBeNull();
    expect(candidate(campaign('a', { endsAt: NOW }), context())).toBeNull();
    expect(candidate(campaign('a', { impressionCap: 10, impressions: 10 }), context())).toBeNull();
    expect(candidate(campaign('a', { locales: ['bg'] }), context())).toBeNull();
    expect(candidate(campaign('a', { categoryKeys: ['digital'] }), context())).toBeNull();
    expect(candidate(campaign('a', { creatives: [] }), context())).toBeNull();
    const targeted = candidate(
      campaign('a', { categoryKeys: ['digital'], locales: ['tr'] }),
      context({ categoryKey: 'digital.epin' }),
    );
    expect(targeted?.reasons).toEqual(['PLACEMENT', 'CATEGORY', 'LANGUAGE']);
    expect(targeted?.mobile?.id).toBe('a-m');
  });

  it('mobil görsel yoksa masaüstü kullanılır (mobil boş)', () => {
    const only = campaign('a', { creatives: [creative('a-b', 'BILLBOARD')] });
    const choice = candidate(only, context());
    expect(choice?.desktop.id).toBe('a-b');
    expect(choice?.mobile).toBeNull();
  });

  it('ağırlığa göre ve tekrarsız seçer', () => {
    const list = [campaign('a', { weight: 1 }), campaign('b', { weight: 3 })];
    expect(pickAds(list, context(), 1, () => 0.1).map((c) => c.campaign.id)).toEqual(['a']);
    expect(pickAds(list, context(), 1, () => 0.5).map((c) => c.campaign.id)).toEqual(['b']);
    expect(pickAds(list, context(), 1, () => 0.999999).map((c) => c.campaign.id)).toEqual(['b']);
    const squares = pickAds(list, context({ slot: 'DIGITAL_SQUARE_ABOVE' }), 3, () => 0);
    expect(squares.map((c) => c.campaign.id)).toEqual(['a', 'b']);
    expect(pickAds([], context(), 1)).toEqual([]);
  });
});
