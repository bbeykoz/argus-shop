import { sitemapIndexXml, type SitemapDay } from '../../lib/sitemap';
import { sitemapApi, sitemapContext, xmlResponse } from '../../server/sitemap';

/** Sitemap dizini (Faz 3d, ADR-0022): dil başına kategori ve gün başına ilan dosyaları. */
export async function GET(request: Request) {
  const { market, baseUrl, locales } = sitemapContext(request);
  const days = await sitemapApi<SitemapDay[]>(market, '/listings');
  if (!days) return new Response(null, { status: 503 });
  return xmlResponse(sitemapIndexXml(baseUrl, locales, days));
}
