import { describe, expect, it } from 'vitest';
import {
  _loadMarketConfigsForTest as loadMarketConfigs,
  getMarketConfig,
  listMarketConfigs,
  negotiateLocale,
  parseAcceptLanguage,
  parseMarketHosts,
  resolveMarketFromHost,
} from './markets.js';
import { MARKETS_CONFIG } from './markets.config.js';
import { AD_FORMATS, AD_SLOT_FORMATS, AD_SLOTS } from './schema.js';

describe('market yapılandırması', () => {
  it('TR → TRY, BG → EUR', () => {
    expect(getMarketConfig('TR').currency).toBe('TRY');
    expect(getMarketConfig('BG').currency).toBe('EUR');
  });

  it('varsayılan diller markete bağlı', () => {
    expect(getMarketConfig('TR').defaultLocale).toBe('tr');
    expect(getMarketConfig('BG').defaultLocale).toBe('bg');
  });

  it('BG marketinde Türkçe desteklenir', () => {
    expect(getMarketConfig('BG').supportedLocales).toContain('tr');
  });

  it('tüm marketleri listeler', () => {
    expect(listMarketConfigs().map((c) => c.code)).toEqual(['TR', 'BG']);
  });

  it('resmî tatiller geçerli ve tekil tarih olmalı', () => {
    expect(getMarketConfig('TR').holidays).toContain('2027-05-19');
    expect(getMarketConfig('BG').holidays).toContain('2027-05-03');
    const withHolidays = (holidays: string[]) => ({
      ...MARKETS_CONFIG,
      TR: { ...MARKETS_CONFIG.TR, holidays },
    });
    expect(() => loadMarketConfigs(withHolidays(['2027-02-30']))).toThrow(/holidays/);
    expect(() => loadMarketConfigs(withHolidays(['2027-01-01', '2027-01-01']))).toThrow(/holidays/);
  });

  it('desteklenmeyen varsayılan dili reddeder', () => {
    const broken = {
      ...MARKETS_CONFIG,
      BG: { ...MARKETS_CONFIG.BG, defaultLocale: 'bg', supportedLocales: ['en'] },
    };
    expect(() => loadMarketConfigs(broken)).toThrow(/defaultLocale/);
  });

  it('geçersiz saat dilimini reddeder', () => {
    const broken = { ...MARKETS_CONFIG, TR: { ...MARKETS_CONFIG.TR, timeZone: 'Mars/Olympus' } };
    expect(() => loadMarketConfigs(broken)).toThrow(/saat dilimi/);
  });

  it("güven puanı ağırlıklarının toplamı 100'ü geçemez", () => {
    const trustWeights = { ...MARKETS_CONFIG.TR.trustWeights, identityVerified: 60 };
    const broken = { ...MARKETS_CONFIG, TR: { ...MARKETS_CONFIG.TR, trustWeights } };
    expect(() => loadMarketConfigs(broken)).toThrow(/Güven puanı/);
  });

  it('analitik: varsayılan dönem en uzun dönemi aşamaz', () => {
    const analytics = { ...MARKETS_CONFIG.TR.analytics, defaultRangeDays: 120 };
    const broken = { ...MARKETS_CONFIG, TR: { ...MARKETS_CONFIG.TR, analytics } };
    expect(() => loadMarketConfigs(broken)).toThrow(/Varsayılan dönem/);
  });

  it('anahtar ile code uyuşmazlığını reddeder', () => {
    const broken = { ...MARKETS_CONFIG, TR: { ...MARKETS_CONFIG.BG } };
    expect(() => loadMarketConfigs(broken)).toThrow(/uyuşmuyor/);
  });

  it('pop-up reklam yeri reklam ağına verilemez; her yerin biçimi tanımlı', () => {
    const ads = {
      ...MARKETS_CONFIG.TR.ads,
      slots: { ...MARKETS_CONFIG.TR.ads.slots, SITE_POPUP: 'NETWORK' },
    };
    const broken = { ...MARKETS_CONFIG, TR: { ...MARKETS_CONFIG.TR, ads } };
    expect(() => loadMarketConfigs(broken)).toThrow(/Pop-up/);
    for (const slot of AD_SLOTS) expect(AD_FORMATS[AD_SLOT_FORMATS[slot].desktop]).toBeDefined();
    expect(getMarketConfig('BG').ads.slots.LISTING_SIDE).toBe('NETWORK');
    for (const market of ['TR', 'BG'] as const) {
      const { slots } = getMarketConfig(market).ads;
      expect(slots.HOME_LEFT).toBe('DIRECT');
      expect(slots.HOME_RIGHT).toBe('DIRECT');
      expect(slots).not.toHaveProperty('DIGITAL_SQUARE_ABOVE');
      expect(slots).not.toHaveProperty('DIGITAL_SQUARE_BELOW');
    }
  });

  it('eksik marketi reddeder', () => {
    expect(() => loadMarketConfigs({ TR: MARKETS_CONFIG.TR })).toThrow();
  });
});

describe('parseMarketHosts / resolveMarketFromHost', () => {
  const hosts = parseMarketHosts(' tr.localhost=TR, BG.localhost=bg ,argus.bg=BG,');

  it('host eşlemesini çözer', () => {
    expect(hosts.size).toBe(3);
    expect(resolveMarketFromHost('tr.localhost:3000', hosts)).toBe('TR');
    expect(resolveMarketFromHost('bg.localhost', hosts)).toBe('BG');
    expect(resolveMarketFromHost('ARGUS.BG', hosts)).toBe('BG');
  });

  it('bilinmeyen host için undefined döner', () => {
    expect(resolveMarketFromHost('evil.example', hosts)).toBeUndefined();
    expect(resolveMarketFromHost(undefined, hosts)).toBeUndefined();
    expect(resolveMarketFromHost('', hosts)).toBeUndefined();
  });

  it('hatalı biçimi reddeder', () => {
    expect(() => parseMarketHosts('tr.localhost')).toThrow(/biçimi/);
    expect(() => parseMarketHosts('a=TR=BG')).toThrow(/biçimi/);
    expect(() => parseMarketHosts('a=DE')).toThrow();
  });
});

describe('negotiateLocale / parseAcceptLanguage', () => {
  it('q değerine göre sıralar', () => {
    expect(parseAcceptLanguage('en;q=0.5, bg-BG, tr;q=0.8, *;q=0.1')).toEqual([
      'bg-BG',
      'tr',
      'en',
    ]);
    expect(parseAcceptLanguage('de;q=0, en;q=abc')).toEqual([]);
    expect(parseAcceptLanguage(undefined)).toEqual([]);
  });

  it('desteklenen ilk dili seçer', () => {
    expect(negotiateLocale('BG', ['de-DE', 'tr-TR'])).toBe('tr');
    expect(negotiateLocale('TR', ['en-US'])).toBe('en');
  });

  it('eşleşme yoksa market varsayılanına düşer', () => {
    expect(negotiateLocale('BG', ['de'])).toBe('bg');
    expect(negotiateLocale('TR', [])).toBe('tr');
  });
});
