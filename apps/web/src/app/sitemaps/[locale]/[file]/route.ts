import type { Locale } from '@argus/types';
import {
  categoryEntries,
  listingEntries,
  pageEntries,
  parseSitemapFile,
  urlsetXml,
  type SitemapCategory,
  type SitemapListing,
} from '../../../../lib/sitemap';
import { legalIndex, sitemapApi, sitemapContext, xmlResponse } from '../../../../server/sitemap';

/** Bir dilin kategori veya ilan sitemap dosyası; her adreste hreflang karşılıkları. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ locale: string; file: string }> },
) {
  const { locale, file: name } = await params;
  const { market, config, baseUrl, locales } = sitemapContext(request);
  const file = parseSitemapFile(name);
  if (!file || !locales.includes(locale as Locale)) return new Response(null, { status: 404 });
  const entries =
    file.kind === 'categories'
      ? await sitemapApi<SitemapCategory[]>(market, '/categories').then(
          (data) => data && categoryEntries(baseUrl, locales, data),
        )
      : file.kind === 'pages'
        ? await legalIndex(market).then((data) => data && pageEntries(baseUrl, locales, data.items))
        : await sitemapApi<SitemapListing[]>(market, `/listings/${file.day}/${file.page}`).then(
            (data) => data && listingEntries(baseUrl, locales, data),
          );
  if (!entries) return new Response(null, { status: 503 });
  return xmlResponse(urlsetXml(locale as Locale, config.defaultLocale, entries));
}
