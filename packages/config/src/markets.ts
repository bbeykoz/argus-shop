import { MARKETS, marketSchema, toLocale, type Locale, type Market } from '@argus/types';
import { MARKETS_CONFIG } from './markets.config.js';
import { marketConfigSchema, type MarketConfig } from './schema.js';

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

const CONFIGS = loadMarketConfigs(MARKETS_CONFIG);

export function getMarketConfig(market: Market): MarketConfig {
  return CONFIGS[market];
}

export function listMarketConfigs(): readonly MarketConfig[] {
  return MARKETS.map((m) => CONFIGS[m]);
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
