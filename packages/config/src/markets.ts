import { MARKETS, marketSchema, toLocale, type Locale, type Market } from '@argus/types';
import { MARKETS_CONFIG } from './markets.config.js';
import { marketConfigSchema, type MarketConfig } from './schema.js';
import { resolveMarketConfig, type MarketOverrides, type ResolveResult } from './settings.js';

/** Yapılandırmayı modül yüklenirken doğrular: hatalı ayar uygulamayı başlatmaz. */
function loadMarketConfigs(raw: Record<string, unknown>): Readonly<Record<Market, MarketConfig>> {
  const result = {} as Record<Market, MarketConfig>;
  for (const market of MARKETS) {
    const parsed = marketConfigSchema.parse(raw[market]);
    if (parsed.code !== market) {
      throw new Error(`Market yapılandırması uyuşmuyor: anahtar ${market}, code ${parsed.code}`);
    }
    result[market] = Object.freeze(parsed);
  }
  return Object.freeze(result);
}

/** Dosyadaki değerler: panelden yapılan değişikliklerin varsayılanı (ADR-0064). */
const DEFAULTS = loadMarketConfigs(MARKETS_CONFIG);

interface Registry {
  /** Geçerli yapılandırma: varsayılan + veritabanındaki fark. Okuma eşzamanlı kalır. */
  readonly configs: Record<Market, MarketConfig>;
  readonly overrides: Record<Market, MarketOverrides>;
}

/**
 * Kayıt süreç genelinde tektir (`globalThis`): Next.js bu paketi sunucu bileşeni, SSR ve
 * instrumentation paketlerine ayrı ayrı gömer; modül içi değişken paylaşılmazdı. Modül yeniden
 * yüklenince (paket kopyası, HMR) önceki farklar yeni varsayılanların üzerine yeniden uygulanır.
 */
const REGISTRY_KEY = Symbol.for('argus.marketConfigRegistry');
const store = globalThis as typeof globalThis & { [REGISTRY_KEY]?: Registry };
const previous = store[REGISTRY_KEY];
store[REGISTRY_KEY] = {
  configs: { ...DEFAULTS },
  overrides: Object.fromEntries(MARKETS.map((m) => [m, {}])) as Record<Market, MarketOverrides>,
};
/** Her çağrıda süreç genelindeki kayıt: önce yüklenen kopyalar da son kaydı görür. */
const registry = (): Registry => store[REGISTRY_KEY]!;

export function getMarketConfig(market: Market): MarketConfig {
  return registry().configs[market];
}

/** Dosyadaki varsayılan yapılandırma (farklar uygulanmadan). */
export function marketDefaults(market: Market): MarketConfig {
  return DEFAULTS[market];
}

/**
 * Panelden kaydedilen farkları uygular. Fark geçersizse (kilitli yol, şema hatası) geçerli
 * yapılandırma değişmez ve sorunlar döner; boş fark dosya değerlerine geri döndürür.
 */
export function applyMarketOverrides(market: Market, overrides: MarketOverrides): ResolveResult {
  const result = resolveMarketConfig(DEFAULTS[market], overrides);
  if (result.ok) {
    registry().configs[market] = Object.freeze(result.config);
    registry().overrides[market] = overrides;
  }
  return result;
}

/** Şu an uygulanmış farklar (sunucudan istemciye aktarmak için). */
export function marketOverrides(market: Market): MarketOverrides {
  return registry().overrides[market];
}

if (previous) {
  for (const market of MARKETS) applyMarketOverrides(market, previous.overrides[market]);
}

export function listMarketConfigs(): readonly MarketConfig[] {
  return MARKETS.map((m) => registry().configs[m]);
}

export type MarketHostMap = ReadonlyMap<string, Market>;

/**
 * `MARKET_HOSTS` değerini çözer. Biçim: `host=MARKET` çiftleri, virgülle ayrılır.
 * Örnek: `tr.localhost=TR,bg.localhost=BG,argus.com.tr=TR,argus.bg=BG`.
 * Host'lar küçük harfe çevrilir; port yazılmaz.
 */
export function parseMarketHosts(value: string): MarketHostMap {
  const map = new Map<string, Market>();
  for (const pair of value.split(',')) {
    const trimmed = pair.trim();
    if (!trimmed) continue;
    const [host, market, ...rest] = trimmed.split('=');
    if (!host || !market || rest.length > 0) {
      throw new Error(`MARKET_HOSTS biçimi hatalı: "${trimmed}" (beklenen host=MARKET)`);
    }
    map.set(host.trim().toLowerCase(), marketSchema.parse(market.trim().toUpperCase()));
  }
  return map;
}

/** `Host` başlığından (port dahil olabilir) marketi bulur; eşleşme yoksa `undefined`. */
export function resolveMarketFromHost(
  hostHeader: string | null | undefined,
  hosts: MarketHostMap,
): Market | undefined {
  if (!hostHeader) return undefined;
  const host = hostHeader.trim().toLowerCase().replace(/:\d+$/, '');
  return hosts.get(host);
}

/**
 * İstenen dil adaylarından (öncelik sırasıyla) market'in desteklediği ilkini seçer;
 * hiçbiri desteklenmiyorsa market'in varsayılan dilini döner.
 */
export function negotiateLocale(market: Market, candidates: readonly string[]): Locale {
  const config = getMarketConfig(market);
  for (const candidate of candidates) {
    const locale = toLocale(candidate);
    if (locale && config.supportedLocales.includes(locale)) return locale;
  }
  return config.defaultLocale;
}

/** `Accept-Language` başlığını q değerine göre sıralanmış dil etiketlerine çevirir. */
export function parseAcceptLanguage(header: string | null | undefined): string[] {
  if (!header) return [];
  return header
    .split(',')
    .map((part, index) => {
      const [tag = '', ...params] = part.trim().split(';');
      const qParam = params.find((p) => p.trim().startsWith('q='));
      const q = qParam ? Number(qParam.trim().slice(2)) : 1;
      return { tag: tag.trim(), q: Number.isFinite(q) ? q : 0, index };
    })
    .filter((entry) => entry.tag && entry.tag !== '*' && entry.q > 0)
    .sort((a, b) => b.q - a.q || a.index - b.index)
    .map((entry) => entry.tag);
}

export { loadMarketConfigs as _loadMarketConfigsForTest };
