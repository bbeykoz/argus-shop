import { localizedUrl, WORLDS } from '@argus/config';
import { LEGAL_SLUGS, listingSlugParam, type LegalDocumentType, type Locale } from '@argus/types';

/** API `GET /v1/sitemap/categories` öğesi. */
export interface SitemapCategory {
  readonly id: string;
  readonly key?: string;
  readonly paths: Partial<Record<Locale, string[]>>;
}

/** API `GET /v1/sitemap/listings` öğesi: yayın günü ve o günün dosya sayısı. */
export interface SitemapDay {
  readonly day: string;
  readonly count: number;
  readonly pages: number;
  readonly lastModified: string | null;
}

/** API `GET /v1/sitemap/listings/:day/:page` öğesi. */
export interface SitemapListing {
  readonly id: string;
  readonly slug: string;
  readonly updatedAt: string;
}

export interface SitemapEntry {
  /** Dile göre tam adres; olmayan dil hreflang'e girmez. */
  readonly urls: Partial<Record<Locale, string>>;
  readonly lastModified?: string | null;
}

/** Dil dosyasının adı: `categories.xml` veya `listings-2026-12-08-1.xml`. */
export type SitemapFile =
  | { readonly kind: 'categories' }
  | { readonly kind: 'pages' }
  | { readonly kind: 'listings'; readonly day: string; readonly page: number };

const LISTINGS_FILE = /^listings-(\d{4}-\d{2}-\d{2})-([1-9]\d{0,3})\.xml$/;

export function parseSitemapFile(name: string): SitemapFile | null {
  if (name === 'categories.xml') return { kind: 'categories' };
  if (name === 'pages.xml') return { kind: 'pages' };
  const match = LISTINGS_FILE.exec(name);
  return match ? { kind: 'listings', day: match[1]!, page: Number(match[2]) } : null;
}

export function sitemapFileName(file: SitemapFile): string {
  if (file.kind === 'listings') return `listings-${file.day}-${file.page}.xml`;
  return `${file.kind}.xml`;
}

const escapeXml = (value: string) =>
  value.replace(
    /[<>&'"]/g,
    (c) => `&${{ '<': 'lt', '>': 'gt', '&': 'amp', "'": 'apos', '"': 'quot' }[c]!};`,
  );

const XML_HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n';

/**
 * Sitemap dizini: her dil için kategori dosyası ve gün başına ilan dosyaları. Dosya `lastmod`
 * değeri günün son değişikliğidir.
 */
export function sitemapIndexXml(
  baseUrl: string,
  locales: readonly Locale[],
  days: readonly SitemapDay[],
): string {
  const items: string[] = [];
  const add = (locale: Locale, file: SitemapFile, lastModified?: string | null) => {
    const loc = `${baseUrl}/sitemaps/${locale}/${sitemapFileName(file)}`;
    const lastmod = lastModified ? `<lastmod>${escapeXml(lastModified)}</lastmod>` : '';
    items.push(`<sitemap><loc>${escapeXml(loc)}</loc>${lastmod}</sitemap>`);
  };
  for (const locale of locales) {
    add(locale, { kind: 'categories' });
    add(locale, { kind: 'pages' });
    for (const day of days) {
      for (let page = 1; page <= day.pages; page += 1) {
        add(locale, { kind: 'listings', day: day.day, page }, day.lastModified);
      }
    }
  }
  return `${XML_HEAD}<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${items.join('\n')}\n</sitemapindex>\n`;
}

/**
 * Bir dilin sitemap dosyası: `loc` o dildeki adres; her adreste diğer dillerin `hreflang`
 * karşılıkları ve `x-default` (marketin varsayılan dili). O dilde adresi olmayan öğe atlanır.
 */
export function urlsetXml(
  locale: Locale,
  defaultLocale: Locale,
  entries: readonly SitemapEntry[],
): string {
  const items: string[] = [];
  for (const entry of entries) {
    const loc = entry.urls[locale];
    if (!loc) continue;
    const links = Object.entries(entry.urls).map(
      ([hreflang, href]) =>
        `<xhtml:link rel="alternate" hreflang="${hreflang}" href="${escapeXml(href)}"/>`,
    );
    const fallback = entry.urls[defaultLocale];
    if (fallback) {
      links.push(
        `<xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(fallback)}"/>`,
      );
    }
    const lastmod = entry.lastModified ? `<lastmod>${escapeXml(entry.lastModified)}</lastmod>` : '';
    items.push(`<url><loc>${escapeXml(loc)}</loc>${lastmod}${links.join('')}</url>`);
  }
  return `${XML_HEAD}<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${items.join('\n')}\n</urlset>\n`;
}

/** Kategori sayfası adresleri (kökten yol, ADR-0021). */
export function categoryEntries(
  baseUrl: string,
  locales: readonly Locale[],
  categories: readonly SitemapCategory[],
): SitemapEntry[] {
  return categories.map((category) => {
    const urls: Partial<Record<Locale, string>> = {};
    for (const locale of locales) {
      const path = category.paths[locale];
      if (path?.length) {
        urls[locale] = `${baseUrl}/${locale}/${path.map(encodeURIComponent).join('/')}`;
      }
    }
    return { urls };
  });
}

/**
 * Oyun sayfaları (giydirme e2): dijital kökün altında oyunun değeri, her dilde aynı. İlanı
 * olmayan oyun `noindex` olduğundan site haritasına girmez.
 */
export function gameEntries(
  baseUrl: string,
  locales: readonly Locale[],
  root: SitemapCategory | undefined,
  games: readonly { readonly value: string; readonly count: number | null }[],
): SitemapEntry[] {
  if (!root) return [];
  return categoryEntries(
    baseUrl,
    locales,
    games
      .filter((game) => (game.count ?? 0) > 0)
      .map((game) => ({
        id: game.value,
        paths: Object.fromEntries(
          Object.entries(root.paths).map(([locale, path]) => [locale, [...path, game.value]]),
        ),
      })),
  );
}

/** İlan sayfası adresleri: adres parçası başlıktan, her dilde aynı. */
export function listingEntries(
  baseUrl: string,
  locales: readonly Locale[],
  listings: readonly SitemapListing[],
): SitemapEntry[] {
  return listings.map((listing) => ({
    urls: Object.fromEntries(
      locales.map((locale) => [
        locale,
        localizedUrl(baseUrl, locale, 'listing', undefined, {
          slug: listingSlugParam(listing.slug, listing.id),
        }),
      ]),
    ),
    lastModified: listing.updatedAt,
  }));
}

/** Emlak endeksinin il ve ilçe sayfaları (ADR-0132); adres parçaları her dilde aynı. */
export function propertyIndexEntries(
  baseUrl: string,
  locales: readonly Locale[],
  places: readonly (readonly string[])[],
): SitemapEntry[] {
  return places.flatMap(([city, district]) =>
    city
      ? [
          {
            urls: Object.fromEntries(
              locales.map((locale) => [
                locale,
                district
                  ? localizedUrl(baseUrl, locale, 'propertyIndexDistrict', undefined, {
                      city,
                      district,
                    })
                  : localizedUrl(baseUrl, locale, 'propertyIndexCity', undefined, { city }),
              ]),
            ),
          },
        ]
      : [],
  );
}

/** robots.txt: hesap ve form sayfaları dışarıda; sitemap dizini adresi. */
export function robotsTxt(baseUrl: string, disallow: readonly string[]): string {
  return [
    'User-agent: *',
    'Allow: /',
    ...disallow.map((path) => `Disallow: ${path}`),
    `Sitemap: ${baseUrl}/sitemap.xml`,
    '',
  ].join('\n');
}

/**
 * Sabit sayfalar: güvenli alışveriş, haftanın fırsatları, kombin, emlak endeksi, alım ilanları, kurumsal sayfalar, yasal metin
 * dizini, yayımlanmış yasal metinler (Faz 9a) ve dünya sayfaları (giydirme a).
 * Metin listesi API'den; metni olmayan tür site haritasına girmez.
 */
export function pageEntries(
  baseUrl: string,
  locales: readonly Locale[],
  legal: readonly { readonly type: LegalDocumentType; readonly publishedAt: string }[],
): SitemapEntry[] {
  const each = (url: (locale: Locale) => string) =>
    Object.fromEntries(locales.map((locale) => [locale, url(locale)]));
  return [
    ...(
      [
        'safety',
        'deals',
        'propertyIndex',
        'buyRequests',
        'about',
        'contact',
        'faq',
        'outfit',
      ] as const
    ).map((page) => ({
      urls: each((locale) => localizedUrl(baseUrl, locale, page)),
    })),
    { urls: each((locale) => localizedUrl(baseUrl, locale, 'legal')) },
    ...legal.map((item) => ({
      urls: each((locale) =>
        localizedUrl(baseUrl, locale, 'legalDocument', undefined, { slug: LEGAL_SLUGS[item.type] }),
      ),
      lastModified: item.publishedAt,
    })),
    // Dünya sayfaları (giydirme a, ADR-0094).
    ...WORLDS.map((world) => ({
      urls: each((locale) =>
        localizedUrl(baseUrl, locale, 'world', undefined, { world: world.slugs[locale] }),
      ),
    })),
  ];
}
