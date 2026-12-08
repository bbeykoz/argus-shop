import type { Env } from '../../src/config/env.js';
import { testEnv } from '../../src/test-env.js';

const pg = process.env.TEST_POSTGRES_URL ?? 'postgresql://argus:argus-dev-password@localhost:5432';

/** Entegrasyon testlerinin veritabanları; geliştirme veritabanlarına asla dokunulmaz. */
export const INT_DATABASES = {
  DATABASE_URL_TR: `${pg}/argus_test_tr`,
  DATABASE_URL_BG: `${pg}/argus_test_bg`,
} as const;

/** Redis'in 15 numaralı veritabanı testlere ayrılmıştır. */
export const INT_REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://localhost:6379/15';

export function intEnv(overrides: Record<string, string> = {}): Env {
  return testEnv({
    ...INT_DATABASES,
    REDIS_URL: INT_REDIS_URL,
    ELASTICSEARCH_URL: process.env.TEST_ELASTICSEARCH_URL ?? 'http://localhost:9200',
    // Geliştirme dizinlerine dokunulmaz.
    SEARCH_INDEX_PREFIX: 'argus-test',
    AUTH_THROTTLE_LIMIT: '1000',
    THROTTLE_LIMIT: '1000',
    ...overrides,
  });
}
