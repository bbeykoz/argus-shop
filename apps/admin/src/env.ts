import { parseTrialDomain } from '@argus/bff';
import { marketSchema, type Market } from '@argus/types';
import { z } from 'zod';

const serverEnvSchema = z.object({
  /** Yönetim panelinin API'ye eriştiği iç adres (BFF; tarayıcı API'ye doğrudan gitmez). */
  API_INTERNAL_URL: z.url({ protocol: /^https?$/ }).default('http://localhost:4000'),
  /**
   * Girişte e-postanın önce aranacağı market. Giriş her iki marketin veritabanına bakar
   * (ADR-0005); bu yalnızca sıradır.
   */
  DEFAULT_MARKET: marketSchema.default('TR'),
  /** Oturum çerezleri yalnızca HTTPS'te (`__Host-` önekiyle). Üretimde zorunlu. */
  COOKIE_SECURE: z.enum(['true', 'false']).optional(),
  /** Önümüzdeki güvenilen vekil sayısı (bkz. web, ADR-0009). */
  TRUSTED_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  /**
   * Kenar vekilin istemci IP'sini tek değer olarak yazdığı başlık (Cloudflare: `cf-connecting-ip`,
   * ADR-0081). Yalnızca köken dışarıya kapalıyken (Cloudflare Tunnel) ayarlanır. Boş: yok sayılır.
   */
  CLIENT_IP_HEADER: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]*$/)
    .default(''),
  /** Sitenin market başına kök adresi: ilan bağlantıları ve 2FA ayar sayfası. */
  APP_BASE_URL_TR: z.url({ protocol: /^https?$/ }).default('http://tr.localhost:3000'),
  APP_BASE_URL_BG: z.url({ protocol: /^https?$/ }).default('http://bg.localhost:3000'),
  /** Panelden değişen market ayarlarının API'den yeniden okunma aralığı (saniye, ADR-0064). */
  MARKET_SETTINGS_REFRESH_SECONDS: z.coerce.number().int().min(5).max(600).default(60),
  /**
   * Panelde gösterilen görsellerin kökenleri (ADR-0080): fotoğraf CDN'i (`MEDIA_PUBLIC_URL`) ve
   * imzalı depolama adresleri (`STORAGE_PUBLIC_URL`, API'deki `S3_PUBLIC_ENDPOINT`). CSP `img-src`.
   */
  MEDIA_PUBLIC_URL: z.union([z.url({ protocol: /^https?$/ }), z.literal('')]).default(''),
  STORAGE_PUBLIC_URL: z.union([z.url({ protocol: /^https?$/ }), z.literal('')]).default(''),
  /** CSP önce yalnızca raporlama modunda açılabilir; ihlal raporu adresi isteğe bağlı. */
  CSP_REPORT_ONLY: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  CSP_REPORT_URI: z.union([z.url({ protocol: /^https$/ }), z.literal('')]).default(''),
  /** Deneme sunucusunda kısa ad ve ikinci adımsız giriş (ADR-0109). Boş: kapalı. */
  TRIAL_LOGIN_DOMAIN: z.string().optional().transform(parseTrialDomain),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
});

export interface ServerEnv {
  readonly apiUrl: string;
  readonly defaultMarket: Market;
  readonly cookieSecure: boolean;
  readonly trustedProxyHops: number;
  /** İstemci IP'sinin okunacağı kenar vekil başlığı; null: yalnızca X-Forwarded-For. */
  readonly clientIpHeader: string | null;
  readonly siteUrls: Readonly<Record<Market, string>>;
  readonly settingsRefreshMs: number;
  readonly imageOrigins: readonly string[];
  readonly csp: { readonly reportOnly: boolean; readonly reportUri: string | null };
  readonly development: boolean;
  /** Deneme girişinin alan adı; null: kapalı. */
  readonly trialLoginDomain: string | null;
}

let cached: ServerEnv | undefined;

/** Sunucu ortam değişkenlerini ilk kullanımda doğrular ve önbelleğe alır. */
export function serverEnv(source: Record<string, string | undefined> = process.env): ServerEnv {
  if (cached && source === process.env) return cached;
  const parsed = serverEnvSchema.parse(source);
  const env = {
    apiUrl: parsed.API_INTERNAL_URL.replace(/\/$/, ''),
    defaultMarket: parsed.DEFAULT_MARKET,
    cookieSecure:
      parsed.COOKIE_SECURE === undefined
        ? parsed.NODE_ENV === 'production'
        : parsed.COOKIE_SECURE === 'true',
    trustedProxyHops: parsed.TRUSTED_PROXY_HOPS,
    clientIpHeader: parsed.CLIENT_IP_HEADER || null,
    siteUrls: {
      TR: parsed.APP_BASE_URL_TR.replace(/\/$/, ''),
      BG: parsed.APP_BASE_URL_BG.replace(/\/$/, ''),
    },
    settingsRefreshMs: parsed.MARKET_SETTINGS_REFRESH_SECONDS * 1_000,
    imageOrigins: [parsed.MEDIA_PUBLIC_URL, parsed.STORAGE_PUBLIC_URL]
      .filter(Boolean)
      .map((url) => new URL(url).origin),
    csp: { reportOnly: parsed.CSP_REPORT_ONLY, reportUri: parsed.CSP_REPORT_URI || null },
    development: parsed.NODE_ENV === 'development',
    trialLoginDomain: parsed.TRIAL_LOGIN_DOMAIN,
  };
  if (source === process.env) cached = env;
  return env;
}
