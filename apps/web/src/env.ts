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
  /** Web sunucusunun API'ye eriştiği iç adres (BFF; tarayıcı API'ye doğrudan gitmez). */
  API_INTERNAL_URL: z.url({ protocol: /^https?$/ }).default('http://localhost:4000'),
  /**
   * Tarayıcının gerçek zamanlı kanala (Socket.IO) bağlandığı API adresi. Tarayıcı token görmez:
   * bağlanmak için BFF'den 60 sn'lik tek kullanımlık bilet alır (ADR-0026).
   */
  REALTIME_PUBLIC_URL: z.url({ protocol: /^https?$/ }).default('http://localhost:4000'),
  /** Oturum çerezleri yalnızca HTTPS'te (`__Host-` önekiyle). Üretimde zorunlu. */
  COOKIE_SECURE: z.enum(['true', 'false']).optional(),
  /**
   * Önümüzdeki güvenilen vekil sayısı (load balancer). İstemci IP'si X-Forwarded-For'un
   * sağından bu kadar atlanarak okunur. 0: başlık yok sayılır, yalnızca Next'in eklediği adres.
   */
  TRUSTED_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  /**
   * Harita stili (MapLibre). Varsayılan: OpenFreeMap (ücretsiz, anahtarsız, OSM verisi). Boş:
   * harita gösterilmez, yalnızca konum adı yazılır.
   */
  MAP_STYLE_URL: z
    .union([z.url({ protocol: /^https?$/ }), z.literal('')])
    .default('https://tiles.openfreemap.org/styles/liberty'),
  /** Sitenin market başına kök adresi: canonical, hreflang ve paylaşım bağlantıları. */
  APP_BASE_URL_TR: z.url({ protocol: /^https?$/ }).default('http://tr.localhost:3000'),
  APP_BASE_URL_BG: z.url({ protocol: /^https?$/ }).default('http://bg.localhost:3000'),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
});

export interface ServerEnv {
  readonly marketHosts: MarketHostMap;
  readonly defaultMarket: Market;
  readonly trustForwardedHost: boolean;
  readonly apiUrl: string;
  readonly realtimeUrl: string;
  readonly cookieSecure: boolean;
  readonly trustedProxyHops: number;
  readonly mapStyleUrl: string | null;
  readonly siteUrls: Readonly<Record<Market, string>>;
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
    apiUrl: parsed.API_INTERNAL_URL.replace(/\/$/, ''),
    realtimeUrl: parsed.REALTIME_PUBLIC_URL.replace(/\/$/, ''),
    cookieSecure:
      parsed.COOKIE_SECURE === undefined
        ? parsed.NODE_ENV === 'production'
        : parsed.COOKIE_SECURE === 'true',
    trustedProxyHops: parsed.TRUSTED_PROXY_HOPS,
    mapStyleUrl: parsed.MAP_STYLE_URL || null,
    siteUrls: {
      TR: parsed.APP_BASE_URL_TR.replace(/\/$/, ''),
      BG: parsed.APP_BASE_URL_BG.replace(/\/$/, ''),
    },
  };
  if (source === process.env) cached = env;
  return env;
}
