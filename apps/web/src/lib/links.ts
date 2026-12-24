import { externalLinkPath, isPlatformUrl, parseOutbound } from '@argus/config';
import type { Locale } from '@argus/types';

/** Bağlantı kuralları ortak pakette (mobil ile aynı, ADR-0093). */
export { isPlatformUrl, parseOutbound } from '@argus/config';

/**
 * Kullanıcı içeriğindeki bağlantının adresi (CLAUDE.md 1.3, Faz 4): platform bağlantısı
 * doğrudan açılır, diğerleri uyarı veren ara sayfadan (`externalLink`) geçer.
 */
export function outboundHref(raw: string, locale: Locale, hosts: readonly string[]): string | null {
  const url = parseOutbound(raw);
  if (!url) return null;
  if (isPlatformUrl(url, hosts)) return url.toString();
  return externalLinkPath(url, locale);
}
