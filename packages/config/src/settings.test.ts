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
  it('Tüm Oyunlar ayarları panelden düzenlenir', () => {
    expect(SETTING_SECTIONS).toContain('games');
  });

  it('şirket bilgileri boş başlar; sosyal hesap yalnızca kendi alan adını kabul eder', () => {
    const schema = sectionSchema('company');
    for (const market of ['TR', 'BG'] as const) {
      const { company } = marketDefaults(market);
      expect(Object.values(company.social).every((url) => url === '')).toBe(true);
      expect(company.legalName).toBe('');
      expect(schema.safeParse(company).success).toBe(true);
    }
    const company = marketDefaults('TR').company;
    const withX = (x: string) =>
      schema.safeParse({ ...company, social: { ...company.social, x } }).success;
    expect(withX('https://x.com/ornek')).toBe(true);
    expect(withX('https://www.twitter.com/ornek')).toBe(true);
    expect(withX('http://x.com/ornek')).toBe(false);
    expect(withX('https://x.com.example.net/ornek')).toBe(false);
    expect(withX('javascript:alert(1)')).toBe(false);
    expect(schema.safeParse({ ...company, email: 'destek' }).success).toBe(false);
    expect(schema.safeParse({ ...company, email: 'destek@example.com' }).success).toBe(true);
  });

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

describe('market ayarları: anahtarla birleşen diziler (mağaza paketleri)', () => {
  const schema = sectionSchema('stores');
  const defaults = marketDefaults('TR').stores;
  const withPrice = (code: string, months: number, priceMinor: number) => ({
    ...defaults,
    plans: defaults.plans.map((plan) =>
      plan.code !== code
        ? plan
        : {
            ...plan,
            periods: plan.periods.map((p) => (p.months === months ? { months, priceMinor } : p)),
          },
    ),
  });

  it('değişen fiyat yalnızca kendi paketi ve dönemiyle yazılır, geri okunur', () => {
    const value = withPrice('retail', 1, 124_990);
    const diff = diffValue(schema, defaults, value);
    expect(diff).toEqual({
      plans: [{ code: 'retail', periods: [{ months: 1, priceMinor: 124_990 }] }],
    });
    expect(mergeValue(schema, defaults, diff)).toEqual(value);
    expect(diffValue(schema, defaults, defaults)).toBeUndefined();
  });

  it('dizinin tamamı olarak yazılmış eski farkta dosyaya eklenen paket kaybolmaz', () => {
    const old = { plans: withPrice('gallery', 1, 100_00).plans.filter((p) => p.code !== 'retail') };
    applyMarketOverrides('TR', { stores: old });
    const plans = getMarketConfig('TR').stores.plans;
    expect(plans.map((p) => p.code)).toEqual(defaults.plans.map((p) => p.code));
    expect(plans[0]!.periods[0]!.priceMinor).toBe(100_00);
  });

  it('eski farkta olmayan bildirim kategorisi varsayılandan gelir, diğer ayarlar düşmez', () => {
    const { questions, ...old } = marketDefaults('TR').notifications.categories;
    const result = applyMarketOverrides('TR', {
      notifications: {
        categories: { ...old, priceDrops: { ...old.priceDrops, defaults: [] } },
        smsDailyLimit: 2,
      },
    });
    expect(result.ok).toBe(true);
    const { categories, smsDailyLimit } = getMarketConfig('TR').notifications;
    expect(categories.questions).toEqual(questions);
    expect(categories.priceDrops.defaults).toEqual([]);
    expect(smsDailyLimit).toBe(2);
  });

  it('yeni dönem eklenebilir; dosyada olmayan paket ve bilinmeyen paket alanı reddedilir', () => {
    const added = resolveMarketConfig(marketDefaults('TR'), {
      stores: { plans: [{ code: 'retail', periods: [{ months: 6, priceMinor: 549_900 }] }] },
    });
    expect(added.ok && added.config.stores.plans.at(-1)!.periods.map((p) => p.months)).toEqual([
      1, 3, 12, 6,
    ]);
    for (const plan of [
      { code: 'yok', categories: ['fashion'], quotas: {}, periods: [{ months: 1, priceMinor: 1 }] },
      { code: 'retail', fiyat: 5 },
    ]) {
      const result = resolveMarketConfig(marketDefaults('TR'), { stores: { plans: [plan] } });
      expect(result.ok ? [] : result.issues.map((issue) => issue.code)).toContain('unknown');
    }
  });

  it('JSON şeması anahtarı taşır (panel paket tablosunu buradan tanır)', () => {
    const json = sectionJsonSchema('stores') as {
      properties: Record<string, { mergeBy?: string }>;
    };
    expect(json.properties.plans!.mergeBy).toBe('code');
  });

  it('Perakende paketi iki markette mağaza dünyasının köklerini kapsar', () => {
    for (const [market, prices] of [
      ['TR', [999_00, 2_699_00, 9_999_00]],
      ['BG', [39_00, 99_00, 399_00]],
    ] as const) {
      const { plans } = marketDefaults(market).stores;
      const retail = plans.find((p) => p.code === 'retail')!;
      expect(retail).toMatchObject({
        categories: ['fashion', 'secondHand', 'cosmetics', 'supermarket'],
        quotas: {},
        seats: 3,
        onSale: true,
        monthlyCreditMinor: plans.find((p) => p.code === 'epinDealer')!.monthlyCreditMinor,
      });
      expect(retail.periods.map((p) => p.priceMinor)).toEqual(prices);
    }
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
