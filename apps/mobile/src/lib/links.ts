import {
  isPlatformUrl,
  matchLocalizedPath,
  parseOutbound,
  type LocalizedPage,
} from '@argus/config';
import { MARKETS, type Market } from '@argus/types';
import type { MobileEnv } from './env';
import { appRouteFor } from './notification-target';

/** Market alan adları (`EXPO_PUBLIC_SITE_URL_*`): kullanıcı içeriğinde platform bağlantısı sayılır. */
export function platformHosts(source: MobileEnv): string[] {
  return MARKETS.map((market) => new URL(source.siteUrls[market]).hostname);
}

/** Bağlantı hangi marketin sitesine ait (alt alan adı dahil); platform dışıysa null. */
export function marketOfUrl(url: URL, source: MobileEnv): Market | null {
  return (
    MARKETS.find((market) => isPlatformUrl(url, [new URL(source.siteUrls[market]).hostname])) ??
    null
  );
}

/**
 * Verisi isteğin market başlığından okunan sayfalar (ilan kimliği ve mağaza adresi marketi
 * taşımaz). Profil, sohbet ve sipariş kimliği marketi taşır; onlar market değişmeden açılır.
 */
const MARKET_BOUND: readonly LocalizedPage[] = ['listing', 'store'];

export interface LinkContext {
  /** Uygulamanın şu anki marketi. */
  readonly market: Market;
  /** Oturum açık mı: hesabın marketi kilitlidir (oturum o markete bağlı). */
  readonly signedIn: boolean;
}

/**
 * Bağlantıya dokununca ne olur (ADR-0093):
 * - `app`: uygulama ekranı; `switchTo` varsa önce market değişir (yalnızca misafirde, sorulmaz).
 * - `site`: platformun sayfası uygulama içi tarayıcıda (ekranı yok veya hesabın marketi farklı).
 * - `external`: platform dışı; uyarı gösterilip onaylanırsa açılır.
 */
export type LinkAction =
  | { readonly kind: 'app'; readonly route: string; readonly switchTo: Market | null }
  | { readonly kind: 'site'; readonly url: string }
  | { readonly kind: 'external'; readonly url: string; readonly host: string };

export function linkAction(
  raw: string | URL,
  source: MobileEnv,
  ctx: LinkContext,
): LinkAction | null {
  const url = typeof raw === 'string' ? parseOutbound(raw) : raw;
  if (!url) return null;
  const market = marketOfUrl(url, source);
  if (!market) return { kind: 'external', url: url.toString(), host: url.hostname };
  const match = matchLocalizedPath(url.pathname);
  const route = match ? appRouteFor({ page: match.page, params: match.params }) : null;
  if (!match || !route) return { kind: 'site', url: url.toString() };
  if (market === ctx.market || !MARKET_BOUND.includes(match.page)) {
    return { kind: 'app', route, switchTo: null };
  }
  if (ctx.signedIn) return { kind: 'site', url: url.toString() };
  return { kind: 'app', route, switchTo: market };
}
