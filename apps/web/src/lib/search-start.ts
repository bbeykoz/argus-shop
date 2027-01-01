import { SEARCH_START_TOPICS } from '@argus/config';
import type { CategoryNode, ListingCard, MoneyView } from './listing-api';
import type { FeaturedStore } from './stores';

/**
 * Boş arama kutusuna tıklanınca açılan öneriler (ADR-0110). Başlıktaki arama mağazaları, önerilen
 * ve fiyatı düşen ürünleri; ana sayfadaki arama birkaç kategoriden gerçek ilanları gösterir.
 */
export const START_SCOPES = ['store', 'general'] as const;
export type StartScope = (typeof START_SCOPES)[number];

/** Ana sayfa aramasındaki kategori ve kategori başına ilan sayısı. */
export const START_TOPICS = 4;
export const START_LISTINGS = 2;
/** Başlıktaki aramada mağaza ve sütun başına ürün sayısı. */
export const START_STORES = 8;
export const START_PRODUCTS = 4;

export interface StartListing {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly price: MoneyView | null;
  readonly previousPrice: MoneyView | null;
  readonly cover: string | null;
  /** En yakın yer adı (ör. Kadıköy). */
  readonly place: string | null;
}

export interface TopicCandidate {
  readonly id: string;
  readonly name: string;
  readonly icon: string | null;
  readonly path: readonly string[];
}

export interface StartTopic extends TopicCandidate {
  readonly count: number;
  readonly listings: readonly StartListing[];
}

export interface StoreStart {
  readonly scope: 'store';
  readonly stores: readonly FeaturedStore[];
  readonly popular: readonly StartListing[];
  readonly drops: readonly StartListing[];
}

export interface GeneralStart {
  readonly scope: 'general';
  readonly topics: readonly StartTopic[];
}

export type SearchStart = (StoreStart | GeneralStart) & {
  /** Trend aramalar (ADR-0146). */
  readonly trends?: readonly string[];
};

export function startListing(card: ListingCard): StartListing {
  return {
    id: card.id,
    slug: card.slug,
    title: card.title,
    price: card.price,
    previousPrice: card.previousPrice ?? null,
    cover: card.cover,
    place: card.place[0] ?? null,
  };
}

/** Önerilecek kategoriler: markette görünenler, yapılandırmadaki sırayla. */
export function topicCandidates(tree: readonly CategoryNode[]): TopicCandidate[] {
  const byKey = new Map<string, TopicCandidate>();
  const walk = (nodes: readonly CategoryNode[], base: readonly string[], icon: string | null) => {
    for (const node of nodes) {
      const path = [...base, node.slug];
      const own = node.icon ?? icon;
      byKey.set(node.key, { id: node.id, name: node.name, icon: own, path });
      walk(node.children, path, own);
    }
  };
  walk(tree, [], null);
  return SEARCH_START_TOPICS.flatMap((key) => byKey.get(key) ?? []);
}

/** Aranan kategorilerin sonuçları; yanıt vermeyen ve ilansız olan düşer. */
export function startTopics(
  results: readonly (readonly [
    TopicCandidate,
    { readonly total: number; readonly items: readonly ListingCard[] } | null,
  ])[],
): StartTopic[] {
  return results
    .flatMap(([topic, result]): StartTopic[] =>
      result && result.items.length > 0
        ? [
            {
              ...topic,
              count: result.total,
              listings: result.items.slice(0, START_LISTINGS).map(startListing),
            },
          ]
        : [],
    )
    .slice(0, START_TOPICS);
}

export function storeStart(data: {
  readonly stores: readonly FeaturedStore[];
  readonly popular: readonly ListingCard[];
  readonly drops: readonly ListingCard[];
}): StoreStart {
  const drops = data.drops.slice(0, START_PRODUCTS).map(startListing);
  const shown = new Set(drops.map((l) => l.id));
  return {
    scope: 'store',
    stores: data.stores.slice(0, START_STORES),
    popular: data.popular
      .filter((l) => !shown.has(l.id))
      .slice(0, START_PRODUCTS)
      .map(startListing),
    drops,
  };
}

/** İndirim yüzdesi; aşağı yuvarlanır (olduğundan büyük gösterilmez), %1'in altı gösterilmez. */
export function discountPercent({
  price,
  previousPrice,
}: Pick<StartListing, 'price' | 'previousPrice'>): number | null {
  if (!price || !previousPrice || previousPrice.amountMinor <= price.amountMinor) return null;
  // Tam sayıyla: `(1 - 80/100) * 100` kayan noktada 19,99… olur ve %19 yazardı.
  const saved = previousPrice.amountMinor - price.amountMinor;
  const percent = Math.floor((saved * 100) / previousPrice.amountMinor);
  return percent > 0 ? percent : null;
}

// --- Son aramalar (yalnızca bu tarayıcıda) --------------------------------------------------------

export const RECENT_SEARCHES_KEY = 'argus.searches';
export const RECENT_SEARCHES_MAX = 6;

export function parseSearches(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value
      .flatMap((item) => (typeof item === 'string' && item.trim() ? [item.trim()] : []))
      .slice(0, RECENT_SEARCHES_MAX);
  } catch {
    return [];
  }
}

export function addSearch(list: readonly string[], text: string): string[] {
  const q = text.trim();
  if (!q) return [...list];
  const same = q.toLocaleLowerCase();
  return [q, ...list.filter((item) => item.toLocaleLowerCase() !== same)].slice(
    0,
    RECENT_SEARCHES_MAX,
  );
}
