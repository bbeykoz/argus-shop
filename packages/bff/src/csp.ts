/**
 * İçerik güvenlik politikası (CSP) ve tarayıcı güvenlik başlıkları (Faz 9h-2, ADR-0080).
 *
 * Betikler istek başına üretilen nonce ve `strict-dynamic` ile çalışır: yalnızca sunucunun
 * çizdiği betikler ve onların yüklediği betikler (Next.js parçaları, reklam ağı) çalışır. Satır
 * içi olay işleyicisi ve dışarıdan enjekte edilen `<script>` engellenir. Kökenler yapılandırmadan
 * gelir; kodda sabit alan adı yalnızca reklam ağının bilinen adresleridir.
 */

export interface CspSources {
  /** Görsel ve video kökenleri: CDN, imzalı depolama adresleri. */
  readonly images?: readonly (string | null | undefined)[];
  /** fetch/WebSocket kökenleri: gerçek zamanlı kanal, harita stili. */
  readonly connect?: readonly (string | null | undefined)[];
  /** Form gönderiminin ve yönlendirmesinin gidebileceği kökenler (ödeme kuruluşu). */
  readonly forms?: readonly (string | null | undefined)[];
}

export interface CspOptions {
  readonly nonce: string;
  /** Geliştirme sunucusu: React hata ayıklaması `eval` ister. */
  readonly development: boolean;
  /** HTTPS'te `upgrade-insecure-requests` eklenir. */
  readonly https: boolean;
  /** Reklam ağı (ADR-0059) açıksa betik, görsel ve çerçeve kökenleri eklenir. */
  readonly ads: boolean;
  readonly sources?: CspSources;
  /** CSP ihlal raporlarının gideceği adres (ör. Sentry güvenlik uç noktası). */
  readonly reportUri?: string | null;
}

/** Google reklam ağının (AdSense) betik, görsel ve çerçeve kökenleri. */
export const AD_NETWORK_ORIGINS = {
  images: [
    'https://pagead2.googlesyndication.com',
    'https://tpc.googlesyndication.com',
    'https://*.doubleclick.net',
    'https://www.google.com',
    'https://*.gstatic.com',
  ],
  connect: [
    'https://pagead2.googlesyndication.com',
    'https://*.doubleclick.net',
    'https://*.google.com',
  ],
  frames: [
    'https://googleads.g.doubleclick.net',
    'https://tpc.googlesyndication.com',
    'https://*.doubleclick.net',
    'https://www.google.com',
  ],
} as const;

/** Adresin kökeni (`https://cdn.example.com`); boş veya geçersizse null. */
export function originOf(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.origin : null;
  } catch {
    return null;
  }
}

/** HTTP kökeni ve WebSocket karşılığı (Socket.IO önce uzun yoklama, sonra WebSocket). */
export function withWebSocket(url: string | null | undefined): string[] {
  const origin = originOf(url);
  if (!origin) return [];
  return [origin, origin.replace(/^http/, 'ws')];
}

/** İstek başına 128 bit nonce (base64). */
export function newNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}

const unique = (values: readonly (string | null | undefined)[]) =>
  [...new Set(values)].filter((v): v is string => Boolean(v));

/** `Content-Security-Policy` değeri. */
export function contentSecurityPolicy(options: CspOptions): string {
  const { sources = {}, ads } = options;
  const media = unique((sources.images ?? []).map(originOf));
  const images = unique([...media, ...(ads ? AD_NETWORK_ORIGINS.images : [])]);
  const connect = unique([
    // WebSocket kökenleri (`withWebSocket`) olduğu gibi; diğerleri kökene indirgenir.
    ...(sources.connect ?? []).map((value) =>
      /^wss?:\/\//.test(value ?? '') ? value : originOf(value),
    ),
    ...(ads ? AD_NETWORK_ORIGINS.connect : []),
  ]);
  const forms = unique((sources.forms ?? []).map(originOf));
  const directives: [string, ...string[]][] = [
    ['default-src', "'self'"],
    [
      'script-src',
      "'self'",
      `'nonce-${options.nonce}'`,
      "'strict-dynamic'",
      ...(options.development ? ["'unsafe-eval'"] : []),
      // Eski tarayıcılar için geri dönüş; nonce'u anlayan tarayıcı ikisini de yok sayar.
      'https:',
      "'unsafe-inline'",
    ],
    // Satır içi `style` öznitelikleri (boyutlar, harita) nonce taşıyamaz.
    ['style-src', "'self'", "'unsafe-inline'"],
    ['img-src', "'self'", 'data:', 'blob:', ...images],
    // İlan videosu; `blob:` yüklemeden önce süreyi okumak için.
    ['media-src', "'self'", 'blob:', ...media],
    ['font-src', "'self'", 'data:'],
    ['connect-src', "'self'", ...connect],
    // Harita çizim işçisi (maplibre) blob ve kendi kökenden.
    ['worker-src', "'self'", 'blob:'],
    ['frame-src', ...(ads ? AD_NETWORK_ORIGINS.frames : ["'none'"])],
    ['frame-ancestors', "'none'"],
    ['form-action', "'self'", ...forms],
    ['base-uri', "'self'"],
    ['object-src', "'none'"],
    ['manifest-src', "'self'"],
    ...(options.https ? ([['upgrade-insecure-requests']] as [string][]) : []),
    ...(options.reportUri ? ([['report-uri', options.reportUri]] as [string, string][]) : []),
  ];
  return directives.map((parts) => parts.join(' ')).join('; ');
}

/** CSP başlığının adı: rapor modunda yalnızca ihlal raporlanır, engellenmez. */
export const cspHeaderName = (reportOnly: boolean) =>
  reportOnly ? 'Content-Security-Policy-Report-Only' : 'Content-Security-Policy';

/**
 * HTTPS'te tarayıcıyı iki yıl boyunca yalnızca HTTPS'e bağlar (alt alan adları dahil). `preload`
 * yok: ön yükleme listesine girmek alan adı sahibinin ayrı kararıdır (ADR-0080).
 */
export const STRICT_TRANSPORT_SECURITY = 'max-age=63072000; includeSubDomains';
