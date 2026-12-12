import { parseEnv, type Env } from './config/env.js';

/** Testler için geçerli, gizli bilgi içermeyen örnek ortam. */
export const TEST_ENV_SOURCE = {
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  DATABASE_URL_TR: 'postgresql://argus:argus@localhost:5432/argus_tr',
  DATABASE_URL_BG: 'postgresql://argus:argus@localhost:5432/argus_bg',
  REDIS_URL: 'redis://localhost:6379',
  ELASTICSEARCH_URL: 'http://localhost:9200',
  S3_ENDPOINT: 'http://localhost:9000',
  S3_BUCKET: 'argus-media',
  S3_ACCESS_KEY: 'argus-dev',
  S3_SECRET_KEY: 'argus-dev-secret',
  SMTP_HOST: 'localhost',
  SMTP_PORT: '1025',
  MARKET_HOSTS: 'tr.localhost=TR,bg.localhost=BG,argus.bg=BG',
  APP_BASE_URL_TR: 'http://tr.localhost:3000',
  APP_BASE_URL_BG: 'http://bg.localhost:3000',
  // Yalnızca test anahtarları (her biri farklı 32 bayt).
  PII_ENC_KEY_TR: Buffer.alloc(32, 1).toString('base64'),
  PAYMENT_WEBHOOK_SECRET_TR: 'test-payment-webhook-secret-tr-0000000000',
  PAYMENT_WEBHOOK_SECRET_BG: 'test-payment-webhook-secret-bg-0000000000',
  CARGO_WEBHOOK_SECRET_TR: 'test-cargo-webhook-secret-tr-000000000000',
  CARGO_WEBHOOK_SECRET_BG: 'test-cargo-webhook-secret-bg-000000000000',
  // Web arayüzü açılana kadar (5f) market ayarında kapalı; testte API açık.
  PAYMENTS_ENABLED_TR: 'true',
  PAYMENTS_ENABLED_BG: 'true',
  PII_ENC_KEY_BG: Buffer.alloc(32, 2).toString('base64'),
  PII_HMAC_KEY_TR: Buffer.alloc(32, 3).toString('base64'),
  PII_HMAC_KEY_BG: Buffer.alloc(32, 4).toString('base64'),
  DIGITAL_ENC_KEY_TR: Buffer.alloc(32, 5).toString('base64'),
  DIGITAL_ENC_KEY_BG: Buffer.alloc(32, 6).toString('base64'),
  JWT_ACCESS_SECRET: 'test-only-jwt-secret-0123456789abcdef',
  AD_TOKEN_SECRET: 'test-only-ad-token-secret-0123456789abc',
  // Testler işleri doğrudan çağırır; arka plan worker'ı açılmaz.
  JOBS_WORKER_ENABLED: 'false',
  MAIL_QUEUE_ENABLED: 'false',
} satisfies Record<string, string>;

export function testEnv(overrides: Record<string, string | undefined> = {}): Env {
  return parseEnv({ ...TEST_ENV_SOURCE, ...overrides });
}
