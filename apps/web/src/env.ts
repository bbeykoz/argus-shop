import { parseMarketHosts, type MarketHostMap } from '@argus/config';
import { marketSchema, type Market } from '@argus/types';
import { z } from 'zod';

const serverEnvSchema = z.object({
  MARKET_HOSTS: z.string().min(1).default('localhost=TR,tr.localhost=TR,bg.localhost=BG'),
  DEFAULT_MARKET: marketSchema.default('TR'),
  /** Ters vekilin X-Forwarded-Host başlığına güvenilsin mi? Yalnızca vekil arkasında true olmalı. */
  TRUST_FORWARDED_HOST: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
});

export interface ServerEnv {
  readonly marketHosts: MarketHostMap;
  readonly defaultMarket: Market;
  readonly trustForwardedHost: boolean;
}

let cached: ServerEnv | undefined;

/** Sunucu ortam değişkenlerini ilk kullanımda doğrular ve önbelleğe alır. */
export function serverEnv(source: Record<string, string | undefined> = process.env): ServerEnv {
  if (cached && source === process.env) return cached;
  const parsed = serverEnvSchema.parse(source);
  const env = {
    marketHosts: parseMarketHosts(parsed.MARKET_HOSTS),
    defaultMarket: parsed.DEFAULT_MARKET,
    trustForwardedHost: parsed.TRUST_FORWARDED_HOST,
  };
  if (source === process.env) cached = env;
  return env;
}
