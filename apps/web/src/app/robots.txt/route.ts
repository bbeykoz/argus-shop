import { robotsTxt } from '../../lib/sitemap';
import { privatePaths, SITEMAP_CACHE, sitemapContext } from '../../server/sitemap';

/** robots.txt: marketin alan adına göre sitemap adresi; giriş ve hesap sayfaları kapalı. */
export function GET(request: Request) {
  const { baseUrl, locales } = sitemapContext(request);
  return new Response(robotsTxt(baseUrl, privatePaths(locales)), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': SITEMAP_CACHE },
  });
}
