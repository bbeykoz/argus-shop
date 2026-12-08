import type { MarketHostMap } from '@argus/config';

/** Ara sayfaya taşınabilecek en uzun bağlantı (sorgu dizesi sınırı). */
export const OUTBOUND_URL_MAX = 2048;

/**
 * Kullanıcı içeriğindeki bağlantıyı doğrular: yalnızca http/https, kullanıcı bilgisi yok.
 * Şemasız yazılmış bağlantı ("ornek.com/x") https kabul edilir. Geçersizse null.
 */
export function parseOutbound(raw: string | null | undefined): URL | null {
  const value = raw?.trim();
  if (!value || value.length > OUTBOUND_URL_MAX) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (url.username || url.password || !url.hostname.includes('.')) return null;
  return url;
}

/** Platformun kendi alan adı veya alt alan adı mı (`MARKET_HOSTS`). */
export function isPlatformUrl(url: URL, hosts: MarketHostMap): boolean {
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  for (const platform of hosts.keys()) {
    if (host === platform || host.endsWith(`.${platform}`)) return true;
  }
  return false;
}

/**
 * Kullanıcı içeriğindeki bağlantının adresi (CLAUDE.md 1.3, Faz 4): platform bağlantısı
 * doğrudan açılır, diğerleri uyarı veren ara sayfadan (`/{locale}/external-link`) geçer.
 */
export function outboundHref(raw: string, locale: string, hosts: MarketHostMap): string | null {
  const url = parseOutbound(raw);
  if (!url) return null;
  if (isPlatformUrl(url, hosts)) return url.toString();
  return `/${locale}/external-link?${new URLSearchParams({ url: url.toString() }).toString()}`;
}
