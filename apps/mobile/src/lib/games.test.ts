import { arrangeGames, gameColors, gameIcon, gameTypes, instantCount, popularGames } from './games';
import type { CategoryNode, FacetView, GameItem } from './api/listing-types';

const game = (value: string, extra: Partial<GameItem> = {}): GameItem => ({
  value,
  name: value.toUpperCase(),
  imageUrl: null,
  count: 0,
  isNew: false,
  isPopular: false,
  accountsBanned: false,
  ...extra,
});
const GAMES = [
  game('other', { count: 90 }),
  game('zula', { count: 3 }),
  game('valorant', { count: 5, isPopular: true }),
  game('roblox', { count: 9, isPopular: true }),
  game('among-us'),
];
const values = (games: readonly GameItem[]) => games.map((g) => g.value);

describe('arrangeGames', () => {
  it('önce popülerler, sonra alfabetik; "diğer" en sonda', () => {
    expect(values(arrangeGames(GAMES, ''))).toEqual([
      'roblox',
      'valorant',
      'among-us',
      'zula',
      'other',
    ]);
  });
  it('yazılana uyanlar kalır', () => {
    expect(values(arrangeGames(GAMES, 'valo'))).toEqual(['valorant']);
    expect(arrangeGames(GAMES, 'yok')).toEqual([]);
  });
});

describe('popularGames', () => {
  it('popülerler; popüler yoksa en çok ilanı olanlar', () => {
    expect(values(popularGames(GAMES))).toEqual(['roblox', 'valorant']);
    const plain = GAMES.map((g) => ({ ...g, isPopular: false }));
    expect(values(popularGames(plain))).toEqual(['roblox', 'valorant', 'zula']);
  });
});

describe('oyun karosu', () => {
  it('renk ve simge oyuna göre sabittir', () => {
    expect(gameColors('valorant')).toEqual(gameColors('valorant'));
    expect(gameColors('valorant').base).not.toBe(gameColors('roblox').base);
    expect(gameIcon('valorant')).toBe('locate');
    expect(gameIcon('bilinmeyen')).toBe('game-controller');
  });
});

describe('gameTypes', () => {
  const node = (id: string, key: string): CategoryNode => ({
    id,
    key,
    name: key,
    slug: id,
    listingType: 'DIGITAL',
    icon: null,
    children: [],
  });
  const root = {
    ...node('d', 'digital'),
    children: [
      node('a', 'digital.gameAccount'),
      node('e', 'digital.epin'),
      node('i', 'digital.items'),
    ],
  };
  const counts = [
    { id: 'e', count: 4 },
    { id: 'a', count: 2 },
  ];
  it('ilanı olan türler ağaç sırasıyla; açık tür ilansız da durur', () => {
    const ids = (banned: boolean, active: string | null) =>
      gameTypes(root, counts, { accountsBanned: banned, activeId: active }).map((t) => t.id);
    expect(ids(false, null)).toEqual(['a', 'e']);
    expect(ids(false, 'i')).toEqual(['a', 'e', 'i']);
    // Hesap satışı yasak oyunda hesap türü hiç görünmez.
    expect(ids(true, 'a')).toEqual(['e']);
  });
});

describe('instantCount', () => {
  const facet = (key: string, buckets: { value: string; count: number }[]): FacetView => ({
    key,
    type: 'SELECT',
    name: key,
    unit: null,
    dependsOn: null,
    buckets: buckets.map((b) => ({ ...b, label: null })),
  });
  it('anında teslim sayısı; alan yoksa null', () => {
    const buckets = [
      { value: 'manual', count: 2 },
      { value: 'instant', count: 7 },
    ];
    expect(instantCount([facet('deliveryType', buckets)])).toBe(7);
    expect(instantCount([facet('server', buckets)])).toBeNull();
    expect(instantCount([facet('deliveryType', [])])).toBeNull();
  });
});
