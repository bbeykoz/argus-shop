import { LOCALIZED_PATHS } from '@argus/config';
import type { Locale } from '@argus/types';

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

/** Platformun kendi alan adı veya alt alan adı mı (`MARKET_HOSTS` anahtarları). */
export function isPlatformUrl(url: URL, hosts: readonly string[]): boolean {
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  return hosts.some((platform) => host === platform || host.endsWith(`.${platform}`));
}

/**
 * Kullanıcı içeriğindeki bağlantının adresi (CLAUDE.md 1.3, Faz 4): platform bağlantısı
 * doğrudan açılır, diğerleri uyarı veren ara sayfadan (`externalLink`) geçer.
 */
export function outboundHref(raw: string, locale: Locale, hosts: readonly string[]): string | null {
  const url = parseOutbound(raw);
  if (!url) return null;
  if (isPlatformUrl(url, hosts)) return url.toString();
  const page = LOCALIZED_PATHS.externalLink[locale];
  return `/${locale}${page}?${new URLSearchParams({ url: url.toString() }).toString()}`;
}
