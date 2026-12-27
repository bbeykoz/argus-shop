import { ACCOUNT_SALE_TYPES, gameArt, type GameGenre } from '@argus/config';
import { matchesGame } from '@argus/i18n';
import type { CategoryNode, FacetView, GameItem } from './api/listing-types';

/** Dijital bölümün oyun alanı ve teslim alanı (katalogdaki anahtarlar). */
export const GAME = 'game';
export const DELIVERY = 'deliveryType';
export const INSTANT = 'instant';

const OTHER = 'other';
/** Keşfet'teki şeritte en çok bu kadar oyun. */
const STRIP_SIZE = 12;

const byCount = (a: GameItem, b: GameItem) => (b.count ?? 0) - (a.count ?? 0);

/** Izgaranın sırası: popülerler, sonra alfabetik; belirli bir oyun olmayan "Diğer" en sonda. */
export function arrangeGames(games: readonly GameItem[], query: string): GameItem[] {
  const rank = (game: GameItem) => (game.value === OTHER ? 2 : game.isPopular ? 0 : 1);
  return games
    .filter((game) => matchesGame(game, query))
    .sort(
      (a, b) =>
        rank(a) - rank(b) ||
        (rank(a) === 0 ? byCount(a, b) : 0) ||
        a.name.localeCompare(b.name, 'en', { numeric: true }),
    );
}

/** Keşfet şeridi: popüler oyunlar; henüz yoksa ilanı en çok olanlar. */
export function popularGames(games: readonly GameItem[]): GameItem[] {
  const named = games.filter((game) => game.value !== OTHER);
  const popular = named.filter((game) => game.isPopular);
  return (popular.length > 0 ? popular : named.filter((game) => (game.count ?? 0) > 0))
    .sort(byCount)
    .slice(0, STRIP_SIZE);
}

/** Afişi yüklenmemiş oyunun karosu: web'deki afişle aynı renk (`gameArt`), koyu zemin. */
export function gameColors(value: string): { readonly base: string; readonly glow: string } {
  const { hue } = gameArt(value);
  return { base: `hsl(${hue}, 60%, 20%)`, glow: `hsl(${(hue + 40) % 360}, 65%, 34%)` };
}

const ICONS = {
  shooter: 'locate',
  mmo: 'shield',
  moba: 'flash',
  racing: 'car-sport',
  sports: 'football',
  sandbox: 'cube',
  social: 'chatbubbles',
  streaming: 'play-circle',
  wallet: 'wallet',
  software: 'code-slash',
  other: 'game-controller',
} as const satisfies Record<GameGenre, string>;

export const gameIcon = (value: string) => ICONS[gameArt(value).genre];

export interface GameType {
  readonly id: string;
  readonly name: string;
  readonly count: number;
}

/**
 * Oyunun türleri, ağaç sırasıyla: ilanı olanlar ve açık olan. Hesap satışı yasak oyunda (market
 * ayarı) hesap türleri hiç gösterilmez.
 */
export function gameTypes(
  root: Pick<CategoryNode, 'children'>,
  counts: readonly { readonly id: string; readonly count: number }[],
  options: { readonly accountsBanned: boolean; readonly activeId: string | null },
): GameType[] {
  const countOf = new Map(counts.map(({ id, count }) => [id, count]));
  return root.children.flatMap(({ id, key, name }) => {
    if (options.accountsBanned && ACCOUNT_SALE_TYPES.includes(key)) return [];
    const count = countOf.get(id) ?? 0;
    return count > 0 || id === options.activeId ? [{ id, name, count }] : [];
  });
}

/** Anında teslim edilen ilan sayısı; bölümde teslim süzgeci yoksa null. */
export function instantCount(facets: readonly FacetView[]): number | null {
  const facet = facets.find(({ key }) => key === DELIVERY);
  if (!facet || !('buckets' in facet)) return null;
  return facet.buckets.find(({ value }) => value === INSTANT)?.count ?? null;
}
