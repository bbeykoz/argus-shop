import { resolveMarketFromHost } from '@argus/config';
import type { Market } from '@argus/types';
import type { ServerEnv } from '../env';

interface HeaderReader {
  get(name: string): string | null;
}

/** Sunucunun kendi adresi (portu olabilir). */
const OWN_HOST = /^(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\])(?::\d+)?$/i;

/**
 * İsteğin marketini alan adından belirler (CLAUDE.md 6.1). `X-Forwarded-Host` yalnızca
 * güvenilen ters vekil arkasında kullanılır; aksi hâlde istemci başlığı taklit edebilir.
 *
 * Tek istisna Next.js'in kendi isteğidir: sunucu eylemi yönlendirince hedef sayfa `localhost`
 * üzerinden çekilir, `Host` kaybolur, ziyaretçinin alan adı `X-Forwarded-Host`ta kalır. Başlık
 * taklit edilse de yalnızca market seçer; o marketin alan adı zaten herkese açıktır.
 */
export function resolveRequestMarket(headers: HeaderReader, env: ServerEnv): Market {
  const host = headers.get('host');
  const forwarded = headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  if (env.trustForwardedHost) {
    return resolveMarketFromHost(forwarded || host, env.marketHosts) ?? env.defaultMarket;
  }
  const internal = host && OWN_HOST.test(host) ? forwarded : undefined;
  return (
    resolveMarketFromHost(internal, env.marketHosts) ??
    resolveMarketFromHost(host, env.marketHosts) ??
    env.defaultMarket
  );
}
