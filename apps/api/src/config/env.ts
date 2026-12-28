import { parseMarketHosts, type MarketHostMap } from '@argus/config';
import { marketSchema, MARKETS, type Market } from '@argus/types';
import { z } from 'zod';

const booleanString = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1');

const csv = z
  .string()
  .default('')
  .transform((v) =>
    v
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );

const postgresUrl = z.url({ protocol: /^postgres(ql)?$/ });

/** Base64 ile kodlanmış 32 baytlık anahtar (AES-256 / HMAC-SHA256). `openssl rand -base64 32` */
const key32 = z.string().transform((value, ctx) => {
  const bytes = Buffer.from(value, 'base64');
  if (bytes.length !== 32) {
    ctx.addIssue({ code: 'custom', message: '32 baytlık base64 anahtar olmalı' });
    return z.NEVER;
  }
  return bytes;
});

/**
 * API ortam değişkenleri. Uygulama açılışta bu şemayla doğrular; hata varsa başlamaz.
 * Gizli değerler yalnızca ortam değişkeni / secret manager'dan gelir (CLAUDE.md 1.4).
 * Değişkenlerin açıklamaları ve örnek değerleri kök dizindeki `.env.example` dosyasındadır.
 */
export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    LOG_PRETTY: booleanString.default(false),

    /** Market başına ayrı veritabanı (ADR-0005). */
    DATABASE_URL_TR: postgresUrl,
    DATABASE_URL_BG: postgresUrl,
    /**
     * Market başına bağlantı havuzunun üst sınırı (ADR-0077). Toplam bağlantı: örnek sayısı ×
     * market sayısı × bu değer; veritabanının `max_connections` sınırının altında kalmalı.
     */
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(200).default(10),
    /** Bu süreyi (ms) aşan sorgu, parametresiz metniyle uyarı olarak loglanır. 0: kapalı. */
    /**
     * `/metrics` erişim anahtarı (Prometheus `authorization`). Boşsa uç üretimde kapalı,
     * geliştirmede açık (ADR-0077).
     */
    METRICS_TOKEN: z.union([z.string().min(32), z.literal('')]).default(''),
    DATABASE_SLOW_QUERY_MS: z.coerce.number().int().min(0).max(60_000).default(500),
    REDIS_URL: z.url({ protocol: /^rediss?$/ }),
    ELASTICSEARCH_URL: z.url({ protocol: /^https?$/ }),
    /** Üretimde Elasticsearch API anahtarı (ADR-0003: TLS ve kimlik doğrulama zorunlu). */
    ELASTICSEARCH_API_KEY: z.string().default(''),
    /** Dizin adlarının öneki: `<önek>-listings-tr`. Testler ayrı önek kullanır. */
    SEARCH_INDEX_PREFIX: z
      .string()
      .regex(/^[a-z][a-z0-9-]{0,30}$/)
      .default('argus'),
    /** Dizin kopya sayısı (tek düğümde 0; üretim kümesinde en az 1). */
    SEARCH_INDEX_REPLICAS: z.coerce.number().int().min(0).max(5).default(0),
    /** Arama outbox'ının tarama aralığı (ms) ve bir turda işlenen kayıt sayısı. */
    SEARCH_SYNC_INTERVAL_MS: z.coerce.number().int().min(100).max(60_000).default(500),
    SEARCH_SYNC_BATCH: z.coerce.number().int().min(1).max(5000).default(500),
    /** İşlenmiş outbox kayıtlarının saklama süresi (yeniden dizinlemede tekrar oynatılır). */
    SEARCH_OUTBOX_RETENTION_HOURS: z.coerce.number().int().min(1).max(720).default(24),

    S3_ENDPOINT: z.url({ protocol: /^https?$/ }),
    S3_REGION: z.string().min(1).default('eu-central-1'),
    S3_BUCKET: z.string().min(3),
    S3_ACCESS_KEY: z.string().min(3),
    S3_SECRET_KEY: z.string().min(8),
    /** S3 uyumlu sunucunun kimlik doğrulamasız sağlık yolu (RustFS: /health, MinIO: /minio/health/live). */
    S3_HEALTH_PATH: z.string().startsWith('/').default('/health'),

    SMTP_HOST: z.string().min(1),
    SMTP_PORT: z.coerce.number().int().min(1).max(65_535),
    SMTP_SECURE: booleanString.default(false),
    SMTP_USER: z.string().default(''),
    SMTP_PASS: z.string().default(''),
    MAIL_FROM: z.string().min(3).default('Argus <no-reply@argus.localhost>'),

    /** E-postadaki bağlantıların kökü (web sitesi), market başına. */
    APP_BASE_URL_TR: z.url({ protocol: /^https?$/ }),
    APP_BASE_URL_BG: z.url({ protocol: /^https?$/ }),

    /** Kişisel veri şifreleme (AES-256-GCM) ve arama özeti (HMAC) anahtarları, market başına. */
    PII_ENC_KEY_TR: key32,
    PII_ENC_KEY_BG: key32,
    PII_HMAC_KEY_TR: key32,
    PII_HMAC_KEY_BG: key32,
    /**
     * Dijital kod ve hesap bilgisi şifreleme (Faz 6, ADR-0037), market başına. Kişisel veri
     * anahtarından ayrıdır. Anahtar döndürmede eski anahtar `_PREVIOUS` ile bir süre okunur.
     */
    DIGITAL_ENC_KEY_TR: key32,
    DIGITAL_ENC_KEY_BG: key32,
    DIGITAL_ENC_KEY_PREVIOUS_TR: key32.optional(),
    DIGITAL_ENC_KEY_PREVIOUS_BG: key32.optional(),

    JWT_ACCESS_SECRET: z.string().min(32),
    /** Reklam gösterim ve tıklama jetonlarının imza anahtarı (Faz 8g, ADR-0059). */
    AD_TOKEN_SECRET: z.string().min(32),
    JWT_ISSUER: z.string().min(1).default('argus-api'),
    ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3_600).default(900),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
    EMAIL_VERIFY_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(48),
    PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().min(5).max(240).default(30),

    /** SMS sağlayıcısı. `dev`: SMS'i Mailpit'e e-posta olarak gönderir (gerçek SMS yok). */
    SMS_PROVIDER: z.enum(['dev']).default('dev'),
    /**
     * Push sağlayıcısı (ADR-0072). `expo`: Expo Push Service (FCM ve APNs). `dev`: push
     * yalnızca loglanır.
     */
    PUSH_PROVIDER: z.enum(['dev', 'expo']).default('dev'),
    /** Expo erişim tokenı: Expo'da gelişmiş push güvenliği açıksa zorunlu (gizli). */
    EXPO_ACCESS_TOKEN: z.string().default(''),
    /**
     * IP itibarı (VPN, vekil, Tor; Faz 7d). `dev`: yalnızca belgeleme aralığı 203.0.113.0/24
     * anonim sayılır (testler için).
     */
    IP_REPUTATION_PROVIDER: z.enum(['dev']).default('dev'),
    /**
     * Taklit alan adı DNS sorgusu (Faz 7f). `dns`: sistem çözümleyicisi. `dev`: yalnızca
     * `DEV_PHISHING_DOMAINS` listesindekiler kayıtlı sayılır (ağa çıkılmaz).
     */
    DOMAIN_RESOLVER: z.enum(['dev', 'dns']).default('dev'),
    /**
     * Sertifika şeffaflık kaydı araması (Faz 7f). `crtsh`: crt.sh. `dev`: yalnızca
     * `DEV_PHISHING_DOMAINS` listesinde aranan adı içerenler döner.
     */
    CERT_LOG_PROVIDER: z.enum(['dev', 'crtsh']).default('dev'),
    DEV_PHISHING_DOMAINS: z
      .string()
      .default('argus-odeme.com,arqus.com.tr,argus-plashtane.bg')
      .transform((value) =>
        value
          .split(',')
          .map((d) => d.trim().toLowerCase())
          .filter(Boolean),
      ),
    /**
     * İşlem e-postaları (doğrulama, şifre sıfırlama) kalıcı kuyruktan (BullMQ) gider. Kapalıysa
     * doğrudan gönderilir (birim testleri).
     */
    MAIL_QUEUE_ENABLED: booleanString.default(true),
    /**
     * Üretim modunda geliştirme taklitlerine (SMS, kimlik, IBAN, otomatik kurumsal onay) izin.
     * Yalnızca yerel docker compose için; gerçek ortamda asla.
     */
    ALLOW_DEV_PROVIDERS: booleanString.default(false),
    /**
     * Deneme sunucusu (ADR-0109): doluysa personel uçları ikinci adım istemez ve örnek veri
     * yüklenebilir. Gerçek ortamda asla; yalnızca `ALLOW_DEV_PROVIDERS` ile birlikte açılır.
     */
    TRIAL_LOGIN_DOMAIN: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^$|^[a-z0-9-]+(\.[a-z0-9-]+)+$/)
      .default(''),
    /** Kimlik doğrulama sağlayıcısı, market başına (TR: NVİ KPS, BG: KYC sağlayıcısı). */
    IDENTITY_PROVIDER_TR: z.enum(['dev']).default('dev'),
    IDENTITY_PROVIDER_BG: z.enum(['dev']).default('dev'),
    /**
     * Canlı destek aracı (Faz 8j, ADR-0062). `dev`: pencere yerine taklit panel; `none`: kapalı.
     * Gerçek araç (Crisp, Intercom vb.) sözleşmeyle eklenir.
     */
    LIVE_CHAT_PROVIDER: z.enum(['none', 'dev']).default('dev'),
    /** Kimlik doğrulama imzası (HMAC-SHA256) anahtarı; araç panelinden alınır. */
    LIVE_CHAT_IDENTITY_SECRET: z.string().min(32).optional(),
    /** IBAN sahibi doğrulama sağlayıcısı (ödeme kuruluşu, Faz 5). */
    IBAN_VERIFIER: z.enum(['dev']).default('dev'),
    /**
     * Ödeme kuruluşu uyarlaması, market başına (ADR-0031). `dev`: kuruluşun ödeme sayfasını ve
     * bildirimlerini taklit eder. Gerçek kuruluş (TR iyzico/PayTR, BG Stripe Connect) sözleşmeyle.
     */
    PAYMENT_PROVIDER_TR: z.enum(['dev']).default('dev'),
    PAYMENT_PROVIDER_BG: z.enum(['dev']).default('dev'),
    /** Kuruluş bildirimlerinin (webhook) imza anahtarı, market başına (en az 32 karakter). */
    PAYMENT_WEBHOOK_SECRET_TR: z.string().min(32),
    PAYMENT_WEBHOOK_SECRET_BG: z.string().min(32),
    /** Kuruluşa giden komutları (onay, iade) tekrar deneyen taramanın aralığı. */
    PAYMENT_COMMAND_SWEEP_MINUTES: z.coerce.number().int().min(1).max(60).default(5),
    /**
     * Güvenli ödemeyi API'de market ayarından bağımsız açar/kapatır (`markets.config.ts →
     * payments.enabled`). Boşsa market ayarı geçerlidir. Web arayüzü açılana kadar (5f) geliştirme
     * ve test ortamında siparişi denemek için.
     */
    PAYMENTS_ENABLED_TR: booleanString.optional(),
    PAYMENTS_ENABLED_BG: booleanString.optional(),
    /**
     * Kargo firması uyarlaması, market başına (ADR-0032). `dev`: gönderi kodu, takip ve teslim
     * bildirimlerini taklit eder. Gerçek firmalar (Yurtiçi, Aras, Econt, Speedy...) sözleşmeyle.
     */
    CARGO_PROVIDER_TR: z.enum(['dev']).default('dev'),
    CARGO_PROVIDER_BG: z.enum(['dev']).default('dev'),
    /** Kargo bildirimlerinin (webhook) imza anahtarı, market başına (en az 32 karakter). */
    CARGO_WEBHOOK_SECRET_TR: z.string().min(32),
    CARGO_WEBHOOK_SECRET_BG: z.string().min(32),
    /** Sipariş zamanlayıcılarının (ödeme süresi, otomatik iade ve onay) tarama aralığı. */
    ORDER_TIMER_SWEEP_SECONDS: z.coerce.number().int().min(10).max(3600).default(60),
    /** Tekrar koruması kayıtlarının saklama süresi. */
    IDEMPOTENCY_KEY_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(48),
    /** Bakım işi (ödenmemiş alımlar, eski bildirimler; ADR-0086) aralığı, dakika. */
    MAINTENANCE_SWEEP_MINUTES: z.coerce.number().int().min(1).max(1440).default(60),
    /** Kayda bağlanmayan yüklemelerin tarama aralığı, saat (depo listelemesi pahalı). */
    UPLOAD_SWEEP_HOURS: z.coerce.number().int().min(1).max(168).default(24),
    /** Kurumsal belge incelemesi: manual (admin, Faz 8) veya auto (yalnızca geliştirme). */
    BUSINESS_REVIEW_MODE: z.enum(['manual', 'auto']).default('manual'),
    /**
     * İlan inceleme modunu bütün marketlerde geçersiz kılar (test ve acil durum). Boşsa market
     * ayarı (`markets.config.ts → listing.reviewMode`) geçerlidir.
     */
    LISTING_REVIEW_MODE: z.enum(['manual', 'auto']).optional(),
    /** Fotoğraf yazılarının okunması (OCR, tesseract.js). Kapalıysa fotoğraf metni taranmaz. */
    OCR_ENABLED: booleanString.default(true),
    /** İlan videosunu işleyen programlar (API imajında kurulu; yerelde PATH'ten bulunur). */
    FFMPEG_PATH: z.string().min(1).default('ffmpeg'),
    FFPROBE_PATH: z.string().min(1).default('ffprobe'),
    /** Fotoğrafla aramanın görsel modeli (ONNX; API imajında kurulu). Boşsa özellik çalışmaz. */
    IMAGE_MODEL_PATH: z.string().min(1).optional(),
    /** Süresi dolan ilanları kapatan taramanın aralığı. */
    LISTING_SWEEP_INTERVAL_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
    KYC_MAX_IDENTITY_ATTEMPTS_PER_DAY: z.coerce.number().int().min(1).default(5),
    /**
     * Fotoğraftan ilan önerisi (ADR-0070). `dev`: fotoğrafa bakmaz, markette en çok ilanı olan
     * kategorileri önerir. Gerçek yapay zekâ sağlayıcısı şirket sözleşmesiyle eklenecek.
     */
    IMAGE_SUGGESTER: z.enum(['dev']).default('dev'),
    /**
     * Google / Apple ile giriş (rakip 3a, ADR-0121). `dev`: onay sayfası sitenin içindeki
     * taklittir; herkes istediği e-postayı yazabilir, gerçek sitede kullanılamaz.
     */
    SOCIAL_PROVIDER: z.enum(['dev']).default('dev'),
    /** Kullanıcı başına günlük öneri sınırı (sağlayıcı ücretli olacak). */
    LISTING_SUGGESTIONS_PER_DAY: z.coerce.number().int().min(1).max(1000).default(30),
    /** Tarayıcının belge yüklediği S3 adresi (konteyner içi adres dışarıdan erişilemiyorsa). */
    S3_PUBLIC_ENDPOINT: z.union([z.url({ protocol: /^https?$/ }), z.literal('')]).default(''),
    /**
     * Herkese açık medyanın (`public/` öneki) taban adresi; üretimde CDN. Boşsa
     * `<S3_PUBLIC_ENDPOINT veya S3_ENDPOINT>/<S3_BUCKET>` kullanılır.
     */
    MEDIA_PUBLIC_URL: z.union([z.url({ protocol: /^https?$/ }), z.literal('')]).default(''),
    /** Aynı anda işlenen fotoğraf sayısı (CPU yükü). */
    PHOTO_WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(16).default(2),
    /** Bu süreç arka plan işlerini (BullMQ worker) çalıştırsın mı. Testlerde kapalı. */
    JOBS_WORKER_ENABLED: booleanString.default(true),
    /** Silme ve süresi dolan dışa aktarma dosyaları için tarama aralığı. */
    PRIVACY_SWEEP_INTERVAL_MINUTES: z.coerce.number().int().min(1).max(1440).default(60),
    /** Favori fiyat düşüşü özetinin saati (cron, marketin kendi saat diliminde). */
    PRICE_DROP_DIGEST_CRON: z
      .string()
      .regex(/^[\d*/,-]+( [\d*/,-]+){4}$/)
      .default('0 9 * * *'),
    /** Kayıtlı arama "yeni ilan" özetinin saati (cron, marketin kendi saat diliminde). */
    SAVED_SEARCH_DIGEST_CRON: z
      .string()
      .regex(/^[\d*/,-]+( [\d*/,-]+){4}$/)
      .default('0 8 * * *'),
    OTP_TTL_SECONDS: z.coerce.number().int().min(60).max(900).default(300),
    OTP_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(5),
    OTP_RESEND_SECONDS: z.coerce.number().int().min(10).max(600).default(60),
    OTP_MAX_PER_PHONE_PER_DAY: z.coerce.number().int().min(1).default(10),

    TOTP_ISSUER: z.string().min(1).default('Argus'),
    MFA_CHALLENGE_TTL_SECONDS: z.coerce.number().int().min(60).max(900).default(300),
    /** Yeni cihaz uyarısı: bu kadar gün içinde görülmemiş cihaz + ağdan girişte e-posta. */
    LOGIN_ALERT_LOOKBACK_DAYS: z.coerce.number().int().min(1).max(365).default(90),

    /** Kaba kuvvet koruması: pencere içinde bu kadar hatalı girişten sonra kilit. */
    LOGIN_MAX_FAILURES_ACCOUNT: z.coerce.number().int().positive().default(5),
    LOGIN_MAX_FAILURES_IP: z.coerce.number().int().positive().default(30),
    LOGIN_LOCK_SECONDS: z.coerce.number().int().positive().default(900),

    MARKET_HOSTS: z
      .string()
      .min(1)
      .transform((value, ctx): MarketHostMap => {
        try {
          return parseMarketHosts(value);
        } catch (error) {
          ctx.addIssue({ code: 'custom', message: (error as Error).message });
          return z.NEVER;
        }
      }),
    /**
     * Markanın resmî alan adları (Faz 7f, ADR-0049): sahte alan adı taramasının kaynağı ve
     * "Güvenli alışveriş" sayfasındaki liste. Biçim `MARKET_HOSTS` ile aynı (`host=MARKET`).
     */
    OFFICIAL_DOMAINS: z
      .string()
      .min(1)
      .default('argus.com.tr=TR,argus.bg=BG')
      .transform((value, ctx): MarketHostMap => {
        try {
          return parseMarketHosts(value);
        } catch (error) {
          ctx.addIssue({ code: 'custom', message: (error as Error).message });
          return z.NEVER;
        }
      }),
    DEFAULT_MARKET: marketSchema.default('TR'),
    /**
     * Express `trust proxy`: X-Forwarded-For hangi vekillerden kabul edilir. Sayı (atlama sayısı),
     * `loopback`, `uniquelocal` veya virgülle ayrılmış CIDR listesi. Boş: hiçbir vekile
     * güvenme. Web BFF istemci IP'sini bu başlıkla iletir.
     */
    TRUST_PROXY: z
      .string()
      .default('')
      .transform((value): boolean | number | string[] => {
        const trimmed = value.trim();
        if (trimmed === '') return false;
        if (/^\d+$/.test(trimmed)) return Number(trimmed);
        return trimmed
          .split(',')
          .map((part) => part.trim())
          .filter(Boolean);
      }),
    /**
     * Kenar vekilin istemci IP'sini tek değer olarak yazdığı başlık (Cloudflare: `cf-connecting-ip`,
     * ADR-0081). Yalnızca köken dışarıya kapalıyken (Cloudflare Tunnel) ayarlanır; başlık yoksa
     * `TRUST_PROXY` kuralı geçerli (web BFF'den gelen istekler). Boş: yok sayılır.
     */
    CLIENT_IP_HEADER: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9-]*$/)
      .default(''),
    CORS_ORIGINS: csv,

    THROTTLE_TTL_MS: z.coerce.number().int().positive().default(60_000),
    THROTTLE_LIMIT: z.coerce.number().int().positive().default(120),
    /** Kimlik uçları (`@AuthThrottle`): IP başına pencere ve sınır. */
    AUTH_THROTTLE_TTL_MS: z.coerce.number().int().positive().default(60_000),
    AUTH_THROTTLE_LIMIT: z.coerce.number().int().positive().default(10),

    SENTRY_DSN: z.union([z.url(), z.literal('')]).default(''),
    SENTRY_ENVIRONMENT: z.string().default('development'),
    SENTRY_TRACES_SAMPLE_RATE: z.coerce.number().min(0).max(1).default(0),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && env.CORS_ORIGINS.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['CORS_ORIGINS'],
        message: 'Üretimde CORS_ORIGINS boş olamaz',
      });
    }
    if (env.TRIAL_LOGIN_DOMAIN && !env.ALLOW_DEV_PROVIDERS) {
      ctx.addIssue({
        code: 'custom',
        path: ['TRIAL_LOGIN_DOMAIN'],
        message: 'Deneme girişi yalnızca ALLOW_DEV_PROVIDERS=true ile açılabilir',
      });
    }
    if (env.NODE_ENV === 'production' && !env.ALLOW_DEV_PROVIDERS) {
      const devOnly = [
        ['SMS_PROVIDER', env.SMS_PROVIDER === 'dev'],
        ['IMAGE_SUGGESTER', env.IMAGE_SUGGESTER === 'dev'],
        ['SOCIAL_PROVIDER', env.SOCIAL_PROVIDER === 'dev'],
        ['PUSH_PROVIDER', env.PUSH_PROVIDER === 'dev'],
        ['IP_REPUTATION_PROVIDER', env.IP_REPUTATION_PROVIDER === 'dev'],
        ['DOMAIN_RESOLVER', env.DOMAIN_RESOLVER === 'dev'],
        ['CERT_LOG_PROVIDER', env.CERT_LOG_PROVIDER === 'dev'],
        ['IDENTITY_PROVIDER_TR', env.IDENTITY_PROVIDER_TR === 'dev'],
        ['IDENTITY_PROVIDER_BG', env.IDENTITY_PROVIDER_BG === 'dev'],
        ['IBAN_VERIFIER', env.IBAN_VERIFIER === 'dev'],
        ['LIVE_CHAT_PROVIDER', env.LIVE_CHAT_PROVIDER === 'dev'],
        ['PAYMENT_PROVIDER_TR', env.PAYMENT_PROVIDER_TR === 'dev'],
        ['PAYMENT_PROVIDER_BG', env.PAYMENT_PROVIDER_BG === 'dev'],
        ['CARGO_PROVIDER_TR', env.CARGO_PROVIDER_TR === 'dev'],
        ['CARGO_PROVIDER_BG', env.CARGO_PROVIDER_BG === 'dev'],
        ['BUSINESS_REVIEW_MODE', env.BUSINESS_REVIEW_MODE === 'auto'],
      ] as const;
      for (const [name, isDev] of devOnly) {
        if (isDev) {
          ctx.addIssue({
            code: 'custom',
            path: [name],
            message:
              'Üretimde geliştirme taklidi kullanılamaz (yerel compose: ALLOW_DEV_PROVIDERS=true)',
          });
        }
      }
    }
    // Aynı anahtarın iki yerde kullanılması bir sızıntının etkisini büyütür.
    const keys = MARKETS.flatMap((m) => [
      [`PII_ENC_KEY_${m}`, env[`PII_ENC_KEY_${m}`]] as const,
      [`PII_HMAC_KEY_${m}`, env[`PII_HMAC_KEY_${m}`]] as const,
      [`DIGITAL_ENC_KEY_${m}`, env[`DIGITAL_ENC_KEY_${m}`]] as const,
    ]);
    const seen = new Set<string>();
    for (const [name, key] of keys) {
      const encoded = key.toString('base64');
      if (seen.has(encoded)) {
        ctx.addIssue({
          code: 'custom',
          path: [name],
          message: 'Anahtarlar birbirinden farklı olmalı',
        });
      }
      seen.add(encoded);
    }
  });

export type Env = z.output<typeof envSchema>;
export const ENV = Symbol('ENV');

type PerMarketKey =
  | 'DATABASE_URL'
  | 'APP_BASE_URL'
  | 'PII_ENC_KEY'
  | 'PII_HMAC_KEY'
  | 'DIGITAL_ENC_KEY'
  | 'DIGITAL_ENC_KEY_PREVIOUS'
  | 'IDENTITY_PROVIDER'
  | 'PAYMENT_PROVIDER'
  | 'PAYMENT_WEBHOOK_SECRET'
  | 'PAYMENTS_ENABLED'
  | 'CARGO_PROVIDER'
  | 'CARGO_WEBHOOK_SECRET';

/** Market başına ayrılmış bir değişkeni okur; kodda `if (market === 'TR')` dallanması gerekmez. */
export function perMarket<K extends PerMarketKey>(
  env: Env,
  key: K,
  market: Market,
): Env[`${K}_${Market}`] {
  return (env as Record<string, unknown>)[`${key}_${market}`] as Env[`${K}_${Market}`];
}

export class EnvValidationError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Ortam değişkenleri geçersiz:\n${issues.map((i) => `  - ${i}`).join('\n')}`);
    this.name = 'EnvValidationError';
  }
}

/** Ortam değişkenlerini doğrular. Hata mesajlarında değerler değil yalnızca alan adları yer alır. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    throw new EnvValidationError(
      result.error.issues.map((issue) => `${issue.path.join('.') || '(kök)'}: ${issue.message}`),
    );
  }
  return result.data;
}
