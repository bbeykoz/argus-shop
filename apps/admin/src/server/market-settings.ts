import { createMarketSettingsSync, type MarketSettingsSync } from '@argus/config';
import type { Market } from '@argus/types';
import { serverEnv } from '../env';

let sync: MarketSettingsSync | undefined;
const failing = new Set<Market>();

/**
 * Panelden değişen market ayarlarını API'den okur ve `getMarketConfig` kaydına uygular
 * (ADR-0064). Sunucu açılışında `instrumentation.ts` başlatır; API yoksa panel dosya
 * varsayılanlarıyla açılır, kesinti başına bir uyarı yazılır.
 */
export async function startMarketSettingsSync(): Promise<void> {
  if (sync) return;
  const env = serverEnv();
  sync = createMarketSettingsSync({
    apiUrl: env.apiUrl,
    intervalMs: env.settingsRefreshMs,
    onError: (market, error) => {
      if (failing.has(market)) return;
      failing.add(market);
      // eslint-disable-next-line no-console -- sunucu günlüğü (Next.js sunucusunda başka günlükçü yok)
      console.warn(`Market ayarları okunamadı (${market}): ${String(error)}`);
    },
  });
  await sync.start();
}
