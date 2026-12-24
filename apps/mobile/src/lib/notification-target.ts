import {
  LOCALIZED_PATHS,
  localizedUrl,
  matchLocalizedPath,
  type LocalizedPage,
} from '@argus/config';
import {
  decodeId,
  isStoreSlug,
  listingIdFromParam,
  type Locale,
  type Market,
  type NotificationTarget,
} from '@argus/types';
import type { MobileEnv } from './env';

/**
 * Bildirim hedefi ve derin bağlantı → uygulama ekranı (ADR-0074). Uygulamanın kendisi açtığı
 * sayfalar `APP_LINK_PAGES` ile aynıdır; diğerleri sitede açılır.
 */
export function appRouteFor(target: NotificationTarget): string | null {
  const params = target.params ?? {};
  switch (target.page) {
    case 'listing': {
      const id = params.slug ? listingIdFromParam(params.slug) : undefined;
      return id ? `/listing/${id}` : null;
    }
    case 'conversation':
      return params.id && /^[A-Za-z0-9_-]{1,128}$/.test(params.id)
        ? `/conversation/${params.id}`
        : null;
    case 'messages':
      return '/messages';
    case 'notifications':
      return '/notifications';
    case 'order':
      return params.id && /^[a-z]{2}_[0-9a-f-]{36}$/.test(params.id) ? `/order/${params.id}` : null;
    case 'userProfile':
      return params.id && decodeId(params.id) ? `/user/${params.id}` : null;
    case 'store':
      return isStoreSlug(params.slug) ? `/store/${params.slug}` : null;
    case 'accountListings':
      return '/my-listings';
    default:
      return null;
  }
}

/** Sitenin yolu (`/tr/ilan/bisiklet-<uuid>`) → uygulama ekranı; tanınmıyorsa null. */
export function appRouteForPath(pathname: string): string | null {
  const match = matchLocalizedPath(pathname);
  return match ? appRouteFor({ page: match.page, params: match.params }) : null;
}

const isPage = (page: string): page is LocalizedPage => Object.hasOwn(LOCALIZED_PATHS, page);

/** Uygulamada ekranı olmayan hedefin sitedeki adresi (sipariş, destek…); bilinmeyen sayfa null. */
export function siteUrlFor(
  source: MobileEnv,
  market: Market,
  locale: Locale,
  target: NotificationTarget,
): string | null {
  if (!isPage(target.page)) return null;
  return localizedUrl(source.siteUrls[market], locale, target.page, undefined, target.params);
}

/** Push verisindeki hedef (`data: {url, page, params}`, ADR-0072); biçim bozuksa null. */
export function pushTargetOf(data: unknown): NotificationTarget | null {
  if (typeof data !== 'object' || data === null) return null;
  const { page, params } = data as { page?: unknown; params?: unknown };
  if (typeof page !== 'string') return null;
  if (params === undefined || params === null) return { page };
  if (typeof params !== 'object') return null;
  const clean: Record<string, string> = {};
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === 'string') clean[key] = value;
  }
  return { page, params: clean };
}

/**
 * Derin bağlantı adresi → expo-router yolu. Uygulamada ekranı olan site adresi `open` ara durağına
 * gider; eşlenemeyen site adresi ana sayfaya düşer. Diğerleri (`argus://…`) olduğu gibi kalır.
 */
export function redirectLink(path: string, source: MobileEnv): string {
  let url: URL;
  try {
    url = new URL(path);
  } catch {
    return path;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return path;
  const hosts = Object.values(source.siteUrls).map((site) => new URL(site).host);
  if (!hosts.includes(url.host)) return path;
  // Market ve oturum burada bilinmez: ekran `open` ara durağında seçilir (ADR-0093).
  return appRouteForPath(url.pathname) ? `/open?url=${encodeURIComponent(url.toString())}` : '/';
}
