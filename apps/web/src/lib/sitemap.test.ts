import { describe, expect, it } from 'vitest';
import {
  categoryEntries,
  gameEntries,
  listingEntries,
  pageEntries,
  parseSitemapFile,
  propertyIndexEntries,
  robotsTxt,
  sitemapFileName,
  sitemapIndexXml,
  urlsetXml,
} from './sitemap';

const BASE = 'https://argus.bg';
const ID = '0193a5b2-7c1e-7f00-8a00-000000000001';

describe('sitemap dosya adları', () => {
  it('kategori ve gün/sayfa dosyaları; geçersiz ad null', () => {
    expect(parseSitemapFile('categories.xml')).toEqual({ kind: 'categories' });
    expect(parseSitemapFile('pages.xml')).toEqual({ kind: 'pages' });
    expect(sitemapFileName({ kind: 'pages' })).toBe('pages.xml');
    expect(parseSitemapFile('listings-2026-12-08-2.xml')).toEqual({
      kind: 'listings',
      day: '2026-12-08',
      page: 2,
    });
    for (const name of ['listings-2026-12-08-0.xml', 'listings-2026-12-08.xml', 'x.xml']) {
      expect(parseSitemapFile(name)).toBeNull();
    }
    expect(sitemapFileName({ kind: 'listings', day: '2026-12-08', page: 3 })).toBe(
      'listings-2026-12-08-3.xml',
    );
  });
});

describe('sitemapIndexXml', () => {
  it('her dil için kategori ve günün her sayfası; lastmod günün son değişikliği', () => {
    const xml = sitemapIndexXml(
      BASE,
      ['bg', 'tr'],
      [{ day: '2026-12-08', count: 12_000, pages: 2, lastModified: '2026-12-08T10:00:00.000Z' }],
    );
    expect(xml).toContain(
      '<sitemap><loc>https://argus.bg/sitemaps/bg/categories.xml</loc></sitemap>',
    );
    expect(xml).toContain(
      '<sitemap><loc>https://argus.bg/sitemaps/tr/listings-2026-12-08-2.xml</loc><lastmod>2026-12-08T10:00:00.000Z</lastmod></sitemap>',
    );
    expect(xml).toContain('<sitemap><loc>https://argus.bg/sitemaps/tr/pages.xml</loc></sitemap>');
    expect(xml.match(/<sitemap>/g)).toHaveLength(8);
  });
});

describe('urlsetXml', () => {
  it('dilin adresi loc; diğer diller ve x-default hreflang; dili olmayan öğe atlanır', () => {
    const entries = categoryEntries(
      BASE,
      ['bg', 'tr', 'en'],
      [
        { id: 'c1', paths: { bg: ['avtomobili'], tr: ['vasita', 'otomobil'] } },
        { id: 'c2', paths: { tr: ['emlak'] } },
      ],
    );
    const xml = urlsetXml('bg', 'bg', entries);
    expect(xml).toContain('xmlns:xhtml="http://www.w3.org/1999/xhtml"');
    expect(xml).toContain('<loc>https://argus.bg/bg/avtomobili</loc>');
    expect(xml).toContain(
      '<xhtml:link rel="alternate" hreflang="tr" href="https://argus.bg/tr/vasita/otomobil"/>',
    );
    expect(xml).toContain(
      '<xhtml:link rel="alternate" hreflang="x-default" href="https://argus.bg/bg/avtomobili"/>',
    );
    expect(xml).not.toContain('emlak');
  });

  it('ilan adresleri her dilde aynı parçayla; XML kaçışı', () => {
    const entries = listingEntries(
      BASE,
      ['bg', 'en'],
      [{ id: ID, slug: 'kolelo', updatedAt: '2026-12-08T10:00:00.000Z' }],
    );
    expect(entries[0]!.urls).toEqual({
      bg: `${BASE}/bg/obyava/kolelo-${ID}`,
      en: `${BASE}/en/listing/kolelo-${ID}`,
    });
    const xml = urlsetXml('en', 'bg', [...entries, { urls: { en: `${BASE}/en/a?x=1&y=<2>` } }]);
    expect(xml).toContain(
      `<loc>${BASE}/en/listing/kolelo-${ID}</loc><lastmod>2026-12-08T10:00:00.000Z</lastmod>`,
    );
    expect(xml).toContain('<loc>https://argus.bg/en/a?x=1&amp;y=&lt;2&gt;</loc>');
  });
});

describe('robotsTxt', () => {
  it('kapalı yollar ve sitemap adresi', () => {
    expect(robotsTxt(BASE, ['/bg/vhod'])).toBe(
      'User-agent: *\nAllow: /\nDisallow: /bg/vhod\nSitemap: https://argus.bg/sitemap.xml\n',
    );
  });
});

describe('pageEntries', () => {
  it('güvenli alışveriş, yasal dizin ve metinler; dile göre yol, metnin yayım tarihi', () => {
    const entries = pageEntries(
      BASE,
      ['bg', 'tr'],
      [{ type: 'TERMS', publishedAt: '2026-12-18T10:00:00.000Z' }],
    );
    expect(entries).toHaveLength(14);
    expect(entries[1]!.urls).toEqual({
      bg: 'https://argus.bg/bg/oferti-na-sedmitsata',
      tr: 'https://argus.bg/tr/haftanin-firsatlari',
    });
    expect(entries[2]!.urls).toEqual({
      bg: 'https://argus.bg/bg/indeks-na-imotite',
      tr: 'https://argus.bg/tr/emlak-endeksi',
    });
    expect(entries[3]!.urls).toEqual({
      bg: 'https://argus.bg/bg/tarsya-da-kupya',
      tr: 'https://argus.bg/tr/alim-ilanlari',
    });
    expect(entries[4]!.urls).toEqual({
      bg: 'https://argus.bg/bg/za-nas',
      tr: 'https://argus.bg/tr/hakkimizda',
    });
    // Dört dünya sayfası (giydirme a): dile göre çevrilmiş yol ve slug.
    expect(entries.at(-1)!.urls).toEqual({
      bg: 'https://argus.bg/bg/razgledai/igri',
      tr: 'https://argus.bg/tr/kesfet/oyun',
    });
    expect(entries[7]!.urls).toEqual({
      bg: 'https://argus.bg/bg/napravi-viziya',
      tr: 'https://argus.bg/tr/kombin-yap',
    });
    expect(entries[8]!.urls).toEqual({
      bg: 'https://argus.bg/bg/pravna-informatsiya',
      tr: 'https://argus.bg/tr/yasal',
    });
    expect(entries[9]).toEqual({
      urls: {
        bg: 'https://argus.bg/bg/pravna-informatsiya/terms',
        tr: 'https://argus.bg/tr/yasal/terms',
      },
      lastModified: '2026-12-18T10:00:00.000Z',
    });
  });
});

describe('gameEntries', () => {
  it('ilanı olan oyunlar dijital kökün altında, her dilde', () => {
    const root = { id: 'digital', paths: { bg: ['igri'], tr: ['e-pin-ve-oyun'] } };
    const games = [
      { value: 'valorant', count: 3 },
      { value: 'zula', count: 0 },
      { value: 'cs2', count: null },
    ];
    expect(gameEntries(BASE, ['bg', 'tr'], root, games)).toEqual([
      {
        urls: {
          bg: 'https://argus.bg/bg/igri/valorant',
          tr: 'https://argus.bg/tr/e-pin-ve-oyun/valorant',
        },
      },
    ]);
    expect(gameEntries(BASE, ['bg'], undefined, games)).toEqual([]);
  });
});

describe('propertyIndexEntries', () => {
  it('il ve ilçe adresleri dile göre yolda, aynı parçalarla', () => {
    expect(propertyIndexEntries(BASE, ['bg', 'en'], [['sofia'], ['sofia', 'samokov']])).toEqual([
      {
        urls: {
          bg: 'https://argus.bg/bg/indeks-na-imotite/sofia',
          en: 'https://argus.bg/en/property-index/sofia',
        },
      },
      {
        urls: {
          bg: 'https://argus.bg/bg/indeks-na-imotite/sofia/samokov',
          en: 'https://argus.bg/en/property-index/sofia/samokov',
        },
      },
    ]);
    expect(propertyIndexEntries(BASE, ['bg'], [[]])).toEqual([]);
  });
});
