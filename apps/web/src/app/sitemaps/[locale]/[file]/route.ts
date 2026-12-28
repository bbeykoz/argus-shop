import type { Locale } from '@argus/types';
import {
  categoryEntries,
  gameEntries,
  listingEntries,
  pageEntries,
  parseSitemapFile,
  propertyIndexEntries,
  urlsetXml,
  type SitemapCategory,
  type SitemapListing,
} from '../../../../lib/sitemap';
import {
  gameIndex,
  legalIndex,
  propertyIndexPlaces,
  sitemapApi,
  sitemapContext,
  xmlResponse,
} from '../../../../server/sitemap';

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
      ? await Promise.all([
          sitemapApi<SitemapCategory[]>(market, '/categories'),
          gameIndex(market),
        ]).then(
          ([data, games]) =>
            data && [
              ...categoryEntries(baseUrl, locales, data),
              // Oyun sayfaları (giydirme e2): dijital kökün altında.
              ...gameEntries(
                baseUrl,
                locales,
                data.find((category) => category.key === config.ads.digitalRoot),
                games,
              ),
            ],
        )
      : file.kind === 'pages'
        ? await Promise.all([legalIndex(market), propertyIndexPlaces(market)]).then(
            ([data, places]) =>
              data && [
                ...pageEntries(baseUrl, locales, data.items),
                ...propertyIndexEntries(baseUrl, locales, places),
              ],
          )
        : await sitemapApi<SitemapListing[]>(market, `/listings/${file.day}/${file.page}`).then(
            (data) => data && listingEntries(baseUrl, locales, data),
          );
  if (!entries) return new Response(null, { status: 503 });
  return xmlResponse(urlsetXml(locale as Locale, config.defaultLocale, entries));
}
