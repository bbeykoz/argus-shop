import { getMarketConfig } from '@argus/config';
import { describe, expect, it } from 'vitest';
import {
  displayDomain,
  isOfficialHost,
  normalizeHost,
  registrableDomain,
  subdomainPart,
} from './domain-names.js';
import { levenshtein, lookalikeOf, permutations, skeleton } from './lookalike.js';

const OFFICIAL = ['argus.com.tr', 'argus.bg'];
const TR = getMarketConfig('TR').phishing;
const BG = getMarketConfig('BG').phishing;

describe('alan adı yardımcıları', () => {
  it('bağlantıdan host: şema, port, yol, kullanıcı bilgisi atılır; IDN punycode', () => {
    expect(normalizeHost('https://user:pw@Odeme.Argus-Pay.com:8443/x?y#z')).toBe(
      'odeme.argus-pay.com',
    );
    expect(normalizeHost('argus-odeme.com/odeme')).toBe('argus-odeme.com');
    expect(normalizeHost('аrgus.com')).toBe('xn--rgus-43d.com');
    expect(normalizeHost('argus.com.tr.')).toBe('argus.com.tr');
  });

  it('geçersiz, IP, noktasız ve http dışı girdiler reddedilir', () => {
    for (const raw of ['', '   ', 'localhost', '192.168.1.1', 'ftp://argus.com', 'http://[::1]/']) {
      expect(normalizeHost(raw)).toBeNull();
    }
    expect(normalizeHost(`${'a'.repeat(250)}.com`)).toBeNull();
    expect(normalizeHost('https://exa mple.com')).toBeNull();
  });

  it('kayıtlı alan adı iki etiketli uzantıları tanır', () => {
    expect(registrableDomain('odeme.argus-pay.com.tr')).toBe('argus-pay.com.tr');
    expect(registrableDomain('a.b.argus.bg')).toBe('argus.bg');
    expect(registrableDomain('com.tr')).toBe('com.tr');
    expect(subdomainPart('argus.com.tr.guvenli.xyz')).toBe('argus.com.tr');
    expect(subdomainPart('argus.bg')).toBe('');
  });

  it('resmî alan adı ve alt alan adları', () => {
    expect(isOfficialHost('www.argus.com.tr', OFFICIAL)).toBe(true);
    expect(isOfficialHost('argus.com.tr.evil.xyz', OFFICIAL)).toBe(false);
    expect(isOfficialHost('notargus.bg', OFFICIAL)).toBe(false);
  });

  it('gösterim biçimi Unicode', () => {
    expect(displayDomain('xn--rgus-43d.com')).toBe('аrgus.com');
    expect(displayDomain('argus.com')).toBe('argus.com');
  });
});

describe('taklit adayları', () => {
  it('TR: uzantı, anahtar sözcük, yazım hatası ve IDN adayları; resmî alan adı yok', () => {
    const list = permutations('argus.com.tr', { ...TR, maxCandidates: 5000 }, OFFICIAL);
    expect(list).toEqual(
      expect.arrayContaining([
        'argus.com',
        'argus.net.tr',
        'argus-com-tr.com',
        'argus-odeme.com',
        'guvenliodeme-argus.com.tr',
        'arqus.com.tr',
        'argu5.com',
        'agrus.com.tr',
        'ar-gus.com.tr',
        'xn--rgus-43d.com.tr',
      ]),
    );
    expect(list).not.toContain('argus.com.tr');
    expect(new Set(list).size).toBe(list.length);
  });

  it('BG: Bulgarca anahtar sözcük ve .bg', () => {
    const list = permutations('argus.bg', { ...BG, maxCandidates: 5000 }, OFFICIAL);
    expect(list).toContain('argus-plashtane.bg');
    expect(list).toContain('argus.eu');
    expect(list).not.toContain('argus.bg');
  });

  it('aday sayısı ayarla sınırlanır; uzantı değişimi önce gelir', () => {
    const list = permutations('argus.com.tr', { ...TR, maxCandidates: 10 }, OFFICIAL);
    expect(list).toHaveLength(10);
    expect(list[0]).toBe('argus.com');
  });

  it('kısa etikette harf düşürme üretilmez', () => {
    const list = permutations('abc.com', { keywords: ['pay'], tlds: ['com'], maxCandidates: 500 });
    expect(list).not.toContain('ab.com');
    expect(list).toContain('abc-pay.com');
  });
});

describe('benzerlik', () => {
  it('iskelet karıştırılan harfleri tekleştirir', () => {
    expect(skeleton('xn--rgus-43d')).toBe(skeleton('argus'));
    expect(skeleton('arqu5')).toBe(skeleton('argus'));
    expect(skeleton('rnail')).toBe(skeleton('mail'));
    expect(levenshtein('argus', 'agrus')).toBe(2);
    expect(levenshtein('', 'abc')).toBe(3);
  });

  it('taklitler resmî alan adını döner', () => {
    const keywords = TR.keywords;
    expect(lookalikeOf('arqus.com', OFFICIAL, keywords)).toBe('argus.com.tr');
    expect(lookalikeOf('xn--rgus-43d.com', OFFICIAL, keywords)).toBe('argus.com.tr');
    expect(lookalikeOf('argus-odeme.com', OFFICIAL, keywords)).toBe('argus.com.tr');
    expect(lookalikeOf('secure.4rgus-shop.xyz', OFFICIAL, keywords)).toBe('argus.com.tr');
    expect(lookalikeOf('argus.com.tr.guvenli.xyz', OFFICIAL, keywords)).toBe('argus.com.tr');
    expect(lookalikeOf('argus.bg.plashtane.eu', OFFICIAL, keywords)).toBe('argus.bg');
    expect(lookalikeOf('argus.net', OFFICIAL, keywords)).toBe('argus.com.tr');
    // Aynı marka iki resmî alan adında: uzantısı tutan seçilir.
    expect(lookalikeOf('argus-plashtane.bg', OFFICIAL, BG.keywords)).toBe('argus.bg');
    expect(lookalikeOf('arqus.bg', OFFICIAL, keywords)).toBe('argus.bg');
  });

  it('resmî, ilgisiz ve yalnızca marka adını içeren alan adları taklit sayılmaz', () => {
    const keywords = TR.keywords;
    expect(lookalikeOf('www.argus.com.tr', OFFICIAL, keywords)).toBeNull();
    expect(lookalikeOf('argusmedia.com', OFFICIAL, keywords)).toBeNull();
    expect(lookalikeOf('example.com', OFFICIAL, keywords)).toBeNull();
    expect(lookalikeOf('abc.com', ['ab.com'], keywords)).toBeNull();
  });
});
