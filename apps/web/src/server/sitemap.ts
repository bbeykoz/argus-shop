import { getMarketConfig, LOCALIZED_PATHS, type MarketConfig } from '@argus/config';
import type { LegalDocumentType, Locale, Market } from '@argus/types';
import { serverEnv } from '../env';
import { resolveRequestMarket } from '../lib/market';

/** Arama motoru dosyaları bir saat önbellekte kalır (yeni ilan ertesi taramada görünür). */
export const SITEMAP_CACHE = 'public, max-age=3600, s-maxage=3600';

/** Dizine girmemesi gereken sayfalar (giriş, hesap, form). Önekler alt sayfaları da kapsar. */
const PRIVATE_PAGES = [
  'register',
  'login',
  'verifyEmail',
  'forgotPassword',
  'resetPassword',
  'newsletterUnsubscribe',
  'account',
  'postListing',
  'buyRequestNew',
] as const;

export interface SitemapContext {
  readonly market: Market;
  readonly config: MarketConfig;
  readonly baseUrl: string;
  readonly locales: readonly Locale[];
}

/** Route handler bağlamı: market alan adından; dil listesi market ayarından. */
export function sitemapContext(request: Request): SitemapContext {
  const env = serverEnv();
  const market = resolveRequestMarket(request.headers, env);
  const config = getMarketConfig(market);
  return { market, config, baseUrl: env.siteUrls[market], locales: config.supportedLocales };
}

export function privatePaths(locales: readonly Locale[]): string[] {
  return locales.flatMap((locale) =>
    PRIVATE_PAGES.map((page) => `/${locale}${LOCALIZED_PATHS[page][locale]}`),
  );
}

/** API'den site haritası verisi (oturumsuz; market başlığıyla). Hata null döner. */
export async function sitemapApi<T>(market: Market, path: string): Promise<T | null> {
  try {
    const response = await fetch(`${serverEnv().apiUrl}/v1/sitemap${path}`, {
      headers: { 'X-Argus-Market': market },
      cache: 'no-store',
    });
    return response.ok ? ((await response.json()) as T) : null;
  } catch {
    return null;
  }
}

/** Marketin oyunları ve ilan sayıları (`GET /v1/games`, oturumsuz). Hata boş liste döner. */
export async function gameIndex(
  market: Market,
): Promise<readonly { readonly value: string; readonly count: number | null }[]> {
  try {
    const response = await fetch(`${serverEnv().apiUrl}/v1/games`, {
      headers: { 'X-Argus-Market': market },
      cache: 'no-store',
    });
    return response.ok
      ? ((await response.json()) as { items: { value: string; count: number | null }[] }).items
      : [];
  } catch {
    return [];
  }
}

/** Emlak endeksinde fiyatı bilinen yerler (`GET /v1/property-index/places`). Hata boş liste döner. */
export async function propertyIndexPlaces(market: Market): Promise<readonly (readonly string[])[]> {
  try {
    const response = await fetch(`${serverEnv().apiUrl}/v1/property-index/places`, {
      headers: { 'X-Argus-Market': market },
      cache: 'no-store',
    });
    return response.ok ? ((await response.json()) as { items: string[][] }).items : [];
  } catch {
    return [];
  }
}

/** Yasal metin dizini (`GET /v1/legal`, oturumsuz). Hata null döner. */
export async function legalIndex(
  market: Market,
): Promise<{ items: { type: LegalDocumentType; publishedAt: string }[] } | null> {
  try {
    const response = await fetch(`${serverEnv().apiUrl}/v1/legal`, {
      headers: { 'X-Argus-Market': market },
      cache: 'no-store',
    });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

export function xmlResponse(body: string): Response {
  return new Response(body, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': SITEMAP_CACHE },
  });
}
