import { resolveMarketFromHost } from '@argus/config';
import type { Market } from '@argus/types';
import type { ServerEnv } from '../env';

interface HeaderReader {
  get(name: string): string | null;
}

/**
 * İsteğin marketini alan adından belirler (CLAUDE.md 6.1). `X-Forwarded-Host` yalnızca
 * güvenilen ters vekil arkasında kullanılır; aksi hâlde istemci başlığı taklit edebilir.
 */
export function resolveRequestMarket(headers: HeaderReader, env: ServerEnv): Market {
  const forwarded = env.trustForwardedHost
    ? headers.get('x-forwarded-host')?.split(',')[0]?.trim()
    : undefined;
  return (
    resolveMarketFromHost(forwarded || headers.get('host'), env.marketHosts) ?? env.defaultMarket
  );
}
