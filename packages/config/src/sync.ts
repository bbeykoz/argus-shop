import { MARKETS, type Market } from '@argus/types';
import { z } from 'zod';
import { applyMarketOverrides } from './markets.js';
import type { MarketOverrides } from './settings.js';

const responseSchema = z.object({
  overrides: z.record(z.string(), z.unknown()),
  updatedAt: z.string().nullable(),
});

export interface MarketSettingsSyncOptions {
  /** API'nin iç adresi (ör. `http://api:4000`). */
  readonly apiUrl: string;
  /** Yenileme aralığı (ms). */
  readonly intervalMs: number;
  /** İlk yüklemede en çok bu kadar beklenir; API yoksa uygulama varsayılanlarla açılır. */
  readonly firstLoadTimeoutMs?: number;
  readonly fetch?: typeof fetch;
  readonly onError?: (market: Market, error: unknown) => void;
}

export interface MarketSettingsSync {
  /** İki marketin farklarını okuyup uygular. Hata olan marketin geçerli kaydı korunur. */
  refresh(): Promise<void>;
  /** İlk yüklemeyi (süre sınırıyla) bekler, sonra aralıkla yeniler. */
  start(): Promise<void>;
  stop(): void;
}

/**
 * Web ve yönetim paneli sunucuları için market ayarı eşitlemesi (ADR-0064): API'nin herkese açık
 * `GET /v1/markets/:market/settings` ucundan farkları okur ve `getMarketConfig` kaydına uygular.
 * Geçersiz fark uygulanmaz (API ile aynı doğrulama).
 */
export function createMarketSettingsSync(options: MarketSettingsSyncOptions): MarketSettingsSync {
  const doFetch = options.fetch ?? fetch;
  const fail = options.onError ?? (() => undefined);
  let timer: ReturnType<typeof setInterval> | undefined;

  const load = async (market: Market) => {
    try {
      const response = await doFetch(
        `${options.apiUrl}/v1/markets/${market.toLowerCase()}/settings`,
        { cache: 'no-store', signal: AbortSignal.timeout(5_000) },
      );
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = responseSchema.parse(await response.json());
      const result = applyMarketOverrides(market, body.overrides as MarketOverrides);
      if (!result.ok) throw new Error(result.issues.map((issue) => issue.path).join(', '));
    } catch (error) {
      fail(market, error);
    }
  };

  const refresh = async () => {
    await Promise.all(MARKETS.map(load));
  };

  return {
    refresh,
    async start() {
      if (timer) return;
      timer = setInterval(() => void refresh(), options.intervalMs);
      timer.unref?.();
      const limit = options.firstLoadTimeoutMs ?? 3_000;
      let wait: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([
        refresh(),
        new Promise<void>((resolve) => {
          wait = setTimeout(resolve, limit);
        }),
      ]);
      clearTimeout(wait);
    },
    stop() {
      clearInterval(timer);
      timer = undefined;
    },
  };
}
