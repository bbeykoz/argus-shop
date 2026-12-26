import type { MarketConfig } from '@argus/config';
import type { Locale } from '@argus/types';
import { isDigitalKey } from '../lib/ads';
import {
  gameInPath,
  toggleInstant,
  typeTiles,
  type RecentDelivery,
  type TypeTile,
} from '../lib/game-page';
import type { GameTile } from '../lib/games';
import type { SearchResult } from '../lib/listing-api';
import { encodeSearch, pathAttributes, type SearchState } from '../lib/search-url';
import { loadCategoryTree } from './listings';
import { cachedPublic, PUBLIC_TTL } from './public-cache';
import { categoryPathname, type CategorySearch } from './search-pages';

type Found = Extract<CategorySearch, { kind: 'ok' }>;

/** Oyun sayfasının girişi için gerekenler (giydirme e2, ADR-0107). */
export interface GamePage {
  readonly game: Pick<GameTile, 'value' | 'name' | 'imageUrl'>;
  readonly rootName: string;
  readonly rootHref: string;
  /** Açık tür; oyunun bütün ilanları görünüyorsa null. */
  readonly type: { readonly id: string; readonly name: string } | null;
  /** Oyunun süzgeçsiz ilan sayısı; arama kapalıysa null (sayı yazılmaz). */
  readonly total: number | null;
  readonly allHref: string;
  readonly tiles: readonly (TypeTile & { readonly href: string })[];
  readonly instantCount: number;
  readonly instantHref: string;
  readonly search: {
    readonly action: string;
    readonly hidden: readonly (readonly [string, string])[];
    readonly q: string;
  };
  readonly deliveries: readonly RecentDelivery[];
}

/** Sayfa bir oyunun sayfasıysa oyunun değeri (üst bilgi ve sayfa ortak kural). */
export function gameOfPage(data: Found, config: MarketConfig): string | null {
  if (!isDigitalKey(data.category.key, config.ads.digitalRoot)) return null;
  return gameInPath(pathAttributes(data.attributes), data.labels, data.state);
}

export const recentDeliveriesPath = (game?: string) =>
  `/v1/digital/recent-deliveries${game ? `?game=${encodeURIComponent(game)}` : ''}`;

export async function loadGamePage(
  data: Found,
  value: string,
  locale: Locale,
  config: MarketConfig,
): Promise<GamePage | null> {
  const { category, attributes, state, labels, basePath, hrefFor } = data;
  const root = (await loadCategoryTree()).find((node) => node.key === config.ads.digitalRoot);
  if (!root) return null;
  const [games, summary, deliveries] = await Promise.all([
    cachedPublic<{ items: readonly GameTile[] }>('/v1/games', PUBLIC_TTL.discovery),
    // Karolar süzgeçten etkilenmez: oyunun bütün ilanlarının sayıları.
    cachedPublic<SearchResult>(
      `/v1/search?category=${root.id}&a.game=${encodeURIComponent(value)}&size=1`,
      PUBLIC_TTL.discovery,
    ),
    cachedPublic<{ items: readonly RecentDelivery[] }>(
      recentDeliveriesPath(value),
      PUBLIC_TTL.discovery,
    ),
  ]);
  const facets = summary.ok ? summary.data.facets : null;
  const delivery = facets?.attributes.find((facet) => facet.key === 'deliveryType');
  const instantCount =
    delivery && 'buckets' in delivery
      ? (delivery.buckets.find((bucket) => bucket.value === 'instant')?.count ?? 0)
      : 0;

  // Tür değişince metin ve genel süzgeçler kalır; türün kendi alanları ve sayfa düşer.
  const { page: _page, view: _view, categoryId: _category, ...generic } = state;
  const keep = encodeSearch(
    { ...generic, attributes: {} },
    { currency: config.currency, locale },
  ).query;
  const rootPath = basePath.slice(0, 1);
  const hrefOf = (...rest: string[]) => categoryPathname(locale, [...rootPath, ...rest], keep);

  const { q, page: _first, ...searching } = state;
  const form = new URL(hrefFor(searching), 'http://argus.invalid');
  const isRoot = category.id === root.id;
  return {
    game: (games.ok ? games.data.items.find((game) => game.value === value) : undefined) ?? {
      value,
      name: labels[0]!,
      imageUrl: null,
    },
    rootName: category.breadcrumb[0]?.name ?? root.name,
    rootHref: categoryPathname(locale, rootPath),
    type: isRoot ? null : { id: category.id, name: category.name },
    total: summary.ok ? summary.data.total.value : null,
    allHref: hrefOf(value),
    tiles: typeTiles(root, new Map(facets?.categories.map((c) => [c.id, c.count]) ?? []), {
      accountsBanned: config.digital.accountBannedGames.includes(value),
      activeId: category.id,
    }).map((tile) => ({ ...tile, href: hrefOf(tile.slug, value) })),
    instantCount,
    instantHref: hrefFor(
      toggleInstant({ ...state, attributes: withoutInstant(state) }, attributes),
    ),
    search: { action: form.pathname, hidden: [...form.searchParams], q: q ?? '' },
    deliveries: deliveries.ok ? deliveries.data.items : [],
  };
}

/** "Anında Teslimat" kutusu her zaman süzgeci açar, kapatmaz. */
function withoutInstant({ attributes }: SearchState): SearchState['attributes'] {
  const { deliveryType: _delivery, ...rest } = attributes;
  return rest;
}
