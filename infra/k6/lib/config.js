// Ortak ayarlar. Değerler ortam değişkeninden: k6 run -e WEB_URL=... -e API_URL=...
export const WEB_URL = __ENV.WEB_URL || 'http://localhost:3000';
export const API_URL = __ENV.API_URL || 'http://localhost:4000';
export const MARKET = (__ENV.MARKET || 'TR').toUpperCase();
export const LOCALE = __ENV.LOCALE || 'tr';
// Tohum aracıyla aynı kural (apps/api/src/bench/load-seed.ts: benchEmail).
export const benchEmail = (n) => `load-${MARKET.toLowerCase()}-${n}@bench.argus.test`;
export const PASSWORD = __ENV.BENCH_PASSWORD || 'bench-load-password';
// setup() bu kadar kullanıcıyla giriş yapar; sanal kullanıcılar anahtarları paylaşır.
export const LOGIN_USERS = Number(__ENV.LOGIN_USERS || 400);
// Yerelleştirilmiş sayfa yolları (packages/config/src/paths.config.ts).
export const PATHS = {
  tr: { search: '/arama', listing: '/ilan', category: '/kategori' },
  bg: { search: '/tarsene', listing: '/obyava', category: '/kategoria' },
  en: { search: '/search', listing: '/listing', category: '/category' },
}[LOCALE];
export const QUERIES = (__ENV.QUERIES || 'renault,kiralık,satılık daire,telefon,clio,istanbul')
  .split(',')
  .map((q) => q.trim());
