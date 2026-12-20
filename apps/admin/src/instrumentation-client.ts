import { config } from 'zod';

/**
 * Zod 4, ilk ayrıştırmada `Function('')` ile JIT desteğini yoklar. Nonce'lu CSP `eval`'e izin
 * vermediği için yoklama yakalanır ama her sayfada bir CSP ihlali raporu üretir (ADR-0080).
 * İstemcide JIT kapalı: doğrulama yorumlanarak çalışır, ihlal raporu oluşmaz.
 */
config({ jitless: true });
