import { parseTrialDomain } from '@argus/bff';
import { parseMarketHosts, type MarketHostMap } from '@argus/config';
import { marketSchema, type Market } from '@argus/types';
import { z } from 'zod';
import { parseAdUnits, type AdNetwork } from './lib/ads';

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
   * Kenar vekilin istemci IP'sini tek değer olarak yazdığı başlık (Cloudflare: `cf-connecting-ip`,
   * ADR-0081). Yalnızca köken dışarıya kapalıyken (Cloudflare Tunnel) ayarlanır. Boş: yok sayılır.
   */
  CLIENT_IP_HEADER: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]*$/)
    .default(''),
  /**
   * Harita stili (MapLibre). Varsayılan: OpenFreeMap (ücretsiz, anahtarsız, OSM verisi). Boş:
   * harita gösterilmez, yalnızca konum adı yazılır.
   */
  MAP_STYLE_URL: z
    .union([z.url({ protocol: /^https?$/ }), z.literal('')])
    .default('https://tiles.openfreemap.org/styles/liberty'),
  /**
   * Herkese açık ilan fotoğraflarının taban adresi (üretimde CDN; API ile aynı değişken). Doluysa
   * sayfa başında bu kökene erken bağlanılır (ADR-0077).
   */
  MEDIA_PUBLIC_URL: z.union([z.url({ protocol: /^https?$/ }), z.literal('')]).default(''),
  /**
   * Depolamanın tarayıcıya açık adresi (API'deki `S3_PUBLIC_ENDPOINT`): imzalı görsel adresleri
   * (ileti fotoğrafı, kanıt, avatar) buradan gelir; CSP `img-src` için (ADR-0080).
   */
  STORAGE_PUBLIC_URL: z.union([z.url({ protocol: /^https?$/ }), z.literal('')]).default(''),
  /** Ödeme kuruluşu sayfalarının kökenleri (virgülle): CSP `form-action` (ADR-0080). */
  PAYMENT_ORIGINS: z.string().default(''),
  /** CSP önce yalnızca raporlama modunda açılabilir (ihlal engellenmez, raporlanır). */
  CSP_REPORT_ONLY: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  /** CSP ihlal raporlarının gideceği adres (ör. Sentry güvenlik uç noktası). */
  CSP_REPORT_URI: z.union([z.url({ protocol: /^https$/ }), z.literal('')]).default(''),
  /** Sitenin market başına kök adresi: canonical, hreflang ve paylaşım bağlantıları. */
  APP_BASE_URL_TR: z.url({ protocol: /^https?$/ }).default('http://tr.localhost:3000'),
  APP_BASE_URL_BG: z.url({ protocol: /^https?$/ }).default('http://bg.localhost:3000'),
  /**
   * Reklam ağına ayrılmış yerlerin sağlayıcısı (ADR-0059). `stub`: geliştirmede gri kutu;
   * `adsense`: Google AdSense (yayıncı kimliği ve yer başına birim gerekir); `off`: yer gizli.
   * Boşsa üretimde `off`, diğer ortamlarda `stub`.
   */
  AD_NETWORK: z.enum(['off', 'stub', 'adsense']).optional(),
  ADSENSE_CLIENT: z.union([z.string().regex(/^ca-pub-\d{10,20}$/), z.literal('')]).optional(),
  /** `LISTING_SIDE=1234567890,DIGITAL_LEFT=…` */
  ADSENSE_UNITS: z.string().default(''),
  /**
   * Boş reklam yerlerini sınırları, boyutu ve sahibiyle çizer (ADR-0110). Yalnızca deneme sitesi
   * içindir; gösterim sayılmaz, reklam ağının betiği yüklenmez.
   */
  AD_PLACEHOLDERS: z
    .enum(['true', 'false', ''])
    .default('false')
    .transform((v) => v === 'true'),
  /** Panelden değişen market ayarlarının API'den yeniden okunma aralığı (saniye, ADR-0064). */
  MARKET_SETTINGS_REFRESH_SECONDS: z.coerce.number().int().min(5).max(600).default(60),
  /**
   * Mobil uygulama bağlantıları (ADR-0072): paket ve bundle kimliği, Apple ekip kimliği ve
   * Android imza sertifikası SHA-256 parmak izleri (virgülle). Boşsa `.well-known` dosyaları 404.
   */
  MOBILE_APP_ID: z
    .string()
    .regex(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/)
    .default('app.argus.mobile'),
  APPLE_TEAM_ID: z.union([z.string().regex(/^[A-Z0-9]{10}$/), z.literal('')]).default(''),
  ANDROID_CERT_FINGERPRINTS: z
    .string()
    .default('')
    .transform((value) =>
      value
        .split(',')
        .map((item) => item.trim().toUpperCase())
        .filter(Boolean),
    )
    .pipe(z.array(z.string().regex(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/))),
  /** Deneme sunucusunda kısa ad ve ikinci adımsız giriş (ADR-0109). Boş: kapalı. */
  TRIAL_LOGIN_DOMAIN: z.string().optional().transform(parseTrialDomain),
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
  /** İstemci IP'sinin okunacağı kenar vekil başlığı; null: yalnızca X-Forwarded-For. */
  readonly clientIpHeader: string | null;
  readonly mapStyleUrl: string | null;
  /** Fotoğraf CDN'inin kökeni (`https://cdn.example`); yoksa null. */
  readonly mediaOrigin: string | null;
  readonly siteUrls: Readonly<Record<Market, string>>;
  readonly adNetwork: AdNetwork;
  /** Boş reklam yerleri işaretlenir (yalnızca deneme sitesi). */
  readonly adPlaceholders: boolean;
  readonly settingsRefreshMs: number;
  readonly appLinks: AppLinkConfig;
  readonly csp: CspConfig;
  readonly development: boolean;
  /** Deneme girişinin alan adı; null: kapalı. */
  readonly trialLoginDomain: string | null;
}

/** Güvenlik başlıkları için kökenler ve mod (ADR-0080). */
export interface CspConfig {
  readonly storageOrigin: string | null;
  readonly paymentOrigins: readonly string[];
  readonly reportOnly: boolean;
  readonly reportUri: string | null;
}

export interface AppLinkConfig {
  readonly appId: string;
  readonly appleTeamId: string | null;
  readonly androidFingerprints: readonly string[];
}

function adNetwork(parsed: z.output<typeof serverEnvSchema>): AdNetwork {
  const kind = parsed.AD_NETWORK ?? (parsed.NODE_ENV === 'production' ? 'off' : 'stub');
  if (kind !== 'adsense') return { kind };
  if (!parsed.ADSENSE_CLIENT) throw new Error('AD_NETWORK=adsense için ADSENSE_CLIENT gerekli');
  return { kind, client: parsed.ADSENSE_CLIENT, units: parseAdUnits(parsed.ADSENSE_UNITS) };
}

/** Virgülle ayrılmış adreslerin kökenleri; geçersiz adres açılışı durdurur. */
function origins(value: string): string[] {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => {
      const url = new URL(item);
      if (url.protocol !== 'https:' && url.protocol !== 'http:') {
        throw new Error(`Geçersiz köken: ${item}`);
      }
      return url.origin;
    });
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
    clientIpHeader: parsed.CLIENT_IP_HEADER || null,
    mapStyleUrl: parsed.MAP_STYLE_URL || null,
    mediaOrigin: parsed.MEDIA_PUBLIC_URL ? new URL(parsed.MEDIA_PUBLIC_URL).origin : null,
    siteUrls: {
      TR: parsed.APP_BASE_URL_TR.replace(/\/$/, ''),
      BG: parsed.APP_BASE_URL_BG.replace(/\/$/, ''),
    },
    adNetwork: adNetwork(parsed),
    adPlaceholders: parsed.AD_PLACEHOLDERS,
    settingsRefreshMs: parsed.MARKET_SETTINGS_REFRESH_SECONDS * 1_000,
    appLinks: {
      appId: parsed.MOBILE_APP_ID,
      appleTeamId: parsed.APPLE_TEAM_ID || null,
      androidFingerprints: parsed.ANDROID_CERT_FINGERPRINTS,
    },
    csp: {
      storageOrigin: parsed.STORAGE_PUBLIC_URL ? new URL(parsed.STORAGE_PUBLIC_URL).origin : null,
      paymentOrigins: origins(parsed.PAYMENT_ORIGINS),
      reportOnly: parsed.CSP_REPORT_ONLY,
      reportUri: parsed.CSP_REPORT_URI || null,
    },
    development: parsed.NODE_ENV === 'development',
    trialLoginDomain: parsed.TRIAL_LOGIN_DOMAIN,
  };
  if (source === process.env) cached = env;
  return env;
}
