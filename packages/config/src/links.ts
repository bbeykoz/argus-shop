import type { Locale } from '@argus/types';
import { LOCALIZED_PATHS } from './paths.config.js';

/**
 * Kullanıcı içeriğindeki bağlantılar (Faz 4, ADR-0025, ADR-0093): web ve mobil aynı kuralı
 * kullanır. Platform bağlantısı doğrudan açılır; diğerleri uyarıdan geçer.
 */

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

/** Platformun kendi alan adı veya alt alan adı mı (market alan adları). */
export function isPlatformUrl(url: URL, hosts: readonly string[]): boolean {
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  return hosts.some((platform) => host === platform || host.endsWith(`.${platform}`));
}

/** Sitede dış bağlantı uyarı sayfasının yolu (`/tr/dis-baglanti?url=…`). */
export function externalLinkPath(url: URL, locale: Locale): string {
  const page = LOCALIZED_PATHS.externalLink[locale];
  return `/${locale}${page}?${new URLSearchParams({ url: url.toString() }).toString()}`;
}

const LINK =
  /\bhttps?:\/\/[^\s<>"]+|\bwww\.[^\s<>"]+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|info|io|me|co|bg|tr|eu|xyz|shop|online|site|app|link|ly)(?:\.(?:tr|bg))?(?:\/[^\s<>"]*)?/gi;

const TRAILING = new Set(['.', ',', ';', ':', '!', '?', ')', ']']);

/** Sondaki noktalamayı atar; düzenli ifade yerine döngü (uzun dizide doğrusal süre). */
function trimTrailingPunctuation(text: string): string {
  let end = text.length;
  while (end > 0 && TRAILING.has(text[end - 1]!)) end -= 1;
  return text.slice(0, end);
}

export type MessagePart =
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'link'; readonly text: string; readonly url: URL };

/**
 * İleti metnini düz metin ve bağlantı parçalarına böler. Geçersiz bağlantı düz metin kalır;
 * sondaki noktalama bağlantıya dahil edilmez.
 */
export function messageParts(text: string): MessagePart[] {
  const parts: MessagePart[] = [];
  let last = 0;
  for (const match of text.matchAll(LINK)) {
    const raw = trimTrailingPunctuation(match[0]);
    const start = match.index;
    const url = parseOutbound(raw);
    if (!url) continue;
    if (start > last) parts.push({ type: 'text', text: text.slice(last, start) });
    parts.push({ type: 'link', text: raw, url });
    last = start + raw.length;
  }
  if (last < text.length) parts.push({ type: 'text', text: text.slice(last) });
  return parts;
}
