import { defineConfig } from 'vitest/config';

/**
 * Entegrasyon testleri: gerçek PostgreSQL (iki market veritabanı), Redis ve Elasticsearch (ICU
 * eklentili imaj, `argus-test-` önekli dizinler) ister.
 * Yerelde önce `pnpm infra:up`; CI'da servis konteynerleri. Test veritabanları geliştirme
 * verisinden ayrıdır (argus_test_tr, argus_test_bg) ve her testte temizlenir.
 */
export default defineConfig({
  test: {
    globals: true,
    include: ['test/**/*.int-spec.ts'],
    globalSetup: ['./test/int/global-setup.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
