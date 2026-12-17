import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  applyMarketOverrides,
  getMarketConfig,
  marketDefaults,
  marketOverrides,
} from './markets.js';
import {
  LOCKED_PATHS,
  SETTING_SECTIONS,
  diffValue,
  mergeValue,
  resolveMarketConfig,
  sectionJsonSchema,
  sectionSchema,
} from './settings.js';

afterEach(() => {
  applyMarketOverrides('TR', {});
  applyMarketOverrides('BG', {});
});

describe('market ayarları: birleştirme ve fark', () => {
  it('nesne alanlarını tek tek birleştirir, kayıtları bütün değiştirir', () => {
    const defaults = marketDefaults('TR');
    const listing = mergeValue(sectionSchema('listing'), defaults.listing, {
      durationDays: 45,
      photos: { max: 10 },
    }) as typeof defaults.listing;
    expect(listing.durationDays).toBe(45);
    expect(listing.renewWindowDays).toBe(defaults.listing.renewWindowDays);
    expect(listing.photos.max).toBe(10);
    expect(listing.photos.maxBytes).toBe(defaults.listing.photos.maxBytes);

    const ads = mergeValue(sectionSchema('ads'), defaults.ads, {
      slots: { HOME_TOP: 'NETWORK' },
    }) as typeof defaults.ads;
    expect(ads.slots).toEqual({ HOME_TOP: 'NETWORK' });
  });

  it('farkı yalnızca değişen yapraklarla çıkarır', () => {
    const defaults = marketDefaults('TR');
    const value = {
      ...defaults.listing,
      durationDays: 60,
      photos: { ...defaults.listing.photos, max: 12 },
    };
    expect(diffValue(sectionSchema('listing'), defaults.listing, value)).toEqual({
      durationDays: 60,
      photos: { max: 12 },
    });
    expect(diffValue(sectionSchema('listing'), defaults.listing, defaults.listing)).toBeUndefined();
    expect(diffValue(sectionSchema('newMemberDays'), defaults.newMemberDays, 99)).toBe(99);
  });

  it('dizileri ve kayıtları bütün olarak karşılaştırır', () => {
    const defaults = marketDefaults('TR');
    const slots = { ...defaults.ads.slots, HOME_TOP: 'NETWORK' };
    expect(diffValue(sectionSchema('ads'), defaults.ads, { ...defaults.ads, slots })).toEqual({
      slots,
    });
  });
});

describe('market ayarları: doğrulama', () => {
  it('geçerli farkı uygular ve getMarketConfig anında görür', () => {
    const result = applyMarketOverrides('TR', { listing: { durationDays: 45 }, newMemberDays: 10 });
    expect(result.ok).toBe(true);
    expect(getMarketConfig('TR').listing.durationDays).toBe(45);
    expect(getMarketConfig('TR').newMemberDays).toBe(10);
    expect(getMarketConfig('BG').listing.durationDays).toBe(
      marketDefaults('BG').listing.durationDays,
    );
    expect(Object.isFrozen(getMarketConfig('TR'))).toBe(true);
    expect(marketOverrides('TR')).toEqual({ listing: { durationDays: 45 }, newMemberDays: 10 });
    expect(marketOverrides('BG')).toEqual({});
  });

  it('boş fark dosya değerlerine döndürür', () => {
    applyMarketOverrides('TR', { listing: { durationDays: 45 } });
    applyMarketOverrides('TR', {});
    expect(getMarketConfig('TR')).toEqual(marketDefaults('TR'));
  });

  it('şema hatasında yapılandırma değişmez ve alan yolu döner', () => {
    const result = applyMarketOverrides('TR', { listing: { durationDays: -1 } });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues[0]).toMatchObject({ path: 'listing.durationDays', code: 'invalid' });
    expect(getMarketConfig('TR').listing.durationDays).toBe(
      marketDefaults('TR').listing.durationDays,
    );
  });

  it('kimlik alanlarını ve bilinmeyen alanları reddeder', () => {
    const result = resolveMarketConfig(marketDefaults('TR'), {
      currency: 'EUR',
      listing: { durationDayz: 3 },
    } as never);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: 'currency', code: 'section' }),
        expect.objectContaining({ path: 'listing.durationDayz', code: 'unknown' }),
      ]),
    );
  });

  it('kilitli yolları reddeder', () => {
    const result = resolveMarketConfig(marketDefaults('TR'), {
      payments: { provider: 'mangopay' },
      shipping: { carriers: [] },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues.map((issue) => issue.path)).toEqual(
      expect.arrayContaining(['payments.provider', 'shipping.carriers']),
    );
  });

  it('çapraz kuralları tam şemayla denetler', () => {
    const result = resolveMarketConfig(marketDefaults('TR'), {
      trustWeights: { emailVerified: 90, phoneVerified: 90 },
    });
    expect(result.ok).toBe(false);
  });
});

describe('market ayarları: şema', () => {
  it('her bölüm şemada var ve kilitli yollar düzenlenebilir bölümlerde', () => {
    for (const section of SETTING_SECTIONS) expect(sectionSchema(section)).toBeDefined();
    for (const path of LOCKED_PATHS) {
      expect(SETTING_SECTIONS).toContain(path.split('.')[0]);
    }
  });

  it('her bölüm için JSON şeması üretir', () => {
    for (const section of SETTING_SECTIONS) {
      expect(sectionJsonSchema(section)).toBeTypeOf('object');
    }
    expect(sectionJsonSchema('listing')).toMatchObject({
      type: 'object',
      properties: { durationDays: { type: 'integer' } },
    });
  });
});

describe('market ayarları: süreç geneli kayıt', () => {
  it('modül yeniden yüklenince farklar korunur', async () => {
    applyMarketOverrides('TR', { newMemberDays: 13 });
    vi.resetModules();
    const fresh = await import('./markets.js');
    expect(fresh.getMarketConfig('TR').newMemberDays).toBe(13);
    fresh.applyMarketOverrides('TR', { newMemberDays: 14 });
    // Önce yüklenen kopya da aynı kaydı okur.
    expect(getMarketConfig('TR').newMemberDays).toBe(14);
    applyMarketOverrides('TR', { newMemberDays: 15 });
    expect(fresh.getMarketConfig('TR').newMemberDays).toBe(15);
  });
});
