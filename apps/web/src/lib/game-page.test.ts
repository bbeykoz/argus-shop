import { describe, expect, it } from 'vitest';
import { walkCategoryPath } from './category-path';
import {
  deliveryParts,
  gameChips,
  gameInPath,
  gameSorts,
  toggleValue,
  typeTiles,
} from './game-page';
import type { CategoryNode, SearchResult } from './listing-api';
import type { FilterAttribute, SearchState } from './search-url';

const attribute = (key: string, dependsOn: string | null = null): FilterAttribute => ({
  key,
  type: 'SELECT',
  name: key,
  dependsOn,
});
const ATTRIBUTES = [
  attribute('deliveryType'),
  attribute('game'),
  attribute('gameServer', 'game'),
  attribute('accountType'),
];
const node = (id: string, slug: string, children: CategoryNode[] = []): CategoryNode => ({
  id,
  key: `digital.${id}`,
  name: id,
  slug,
  listingType: 'DIGITAL',
  icon: null,
  children,
});
const VALORANT: SearchState = { attributes: { game: { values: ['valorant'] } } };

describe('deliveryParts', () => {
  it.each([
    [0, 'seconds', 1],
    [38, 'seconds', 38],
    [120, 'minutes', 2],
    [89 * 60, 'minutes', 89],
    [5400, 'hours', 2],
    [47 * 3600, 'hours', 47],
    [3 * 86_400, 'days', 3],
  ])('%i saniye', (seconds, unit, value) => {
    expect(deliveryParts(seconds)).toEqual({ unit, value });
  });
});

describe('oyun sayfası adresi', () => {
  const root = node('digital', 'e-pin-ve-oyun', [node('steam', 'steam')]);

  it('oyunla aynı adlı alt kategori kazanır; diğer parçalar oyuna kalır', () => {
    expect(walkCategoryPath([root], 'e-pin-ve-oyun/steam')).toMatchObject({
      trail: [{ id: 'digital' }, { id: 'steam' }],
      rest: [],
    });
    expect(walkCategoryPath([root], 'e-pin-ve-oyun/valorant')).toMatchObject({
      trail: [{ id: 'digital' }],
      rest: ['valorant'],
    });
    expect(walkCategoryPath([root], 'valorant')).toBeNull();
  });

  it('yalnızca yolda yazılı oyun oyun sayfasıdır', () => {
    const chain = [attribute('game'), attribute('gameServer', 'game')];
    expect(gameInPath(chain, ['Valorant'], VALORANT)).toBe('valorant');
    // Sorguda birden çok oyun: yolda ad yok.
    expect(gameInPath(chain, [], { attributes: { game: { values: ['cs2', 'rust'] } } })).toBeNull();
    expect(gameInPath([attribute('brand')], ['BMW'], VALORANT)).toBeNull();
  });
});

describe('typeTiles', () => {
  const root = node('digital', 'e-pin-ve-oyun', [
    node('epin', 'e-pin'),
    node('gameAccount', 'oyun-hesabi'),
    node('randomAccounts', 'random-hesap'),
    node('items', 'item'),
  ]);
  const counts = new Map([
    ['epin', 4],
    ['gameAccount', 2],
    ['randomAccounts', 1],
  ]);

  it('ilanı olan türler; açık tür boş olsa da durur', () => {
    const keys = (activeId: string) =>
      typeTiles(root, counts, { accountsBanned: false, activeId }).map((tile) => tile.id);
    expect(keys('digital')).toEqual(['epin', 'gameAccount', 'randomAccounts']);
    expect(keys('items')).toEqual(['epin', 'gameAccount', 'randomAccounts', 'items']);
  });

  it('hesap satışı yasak oyunda hesap karoları yok', () => {
    const tiles = typeTiles(root, counts, { accountsBanned: true, activeId: 'digital' });
    expect(tiles.map((tile) => tile.id)).toEqual(['epin']);
  });
});

describe('hızlı süzgeçler ve sıralama', () => {
  const buckets = (...values: string[]) =>
    values.map((value) => ({ value, label: value, count: 1 }));
  const facet = (key: string, values: string[]) => ({
    ...attribute(key),
    unit: null,
    buckets: buckets(...values),
  });
  const facets = {
    categories: [],
    price: { min: null, max: null },
    attributes: [
      facet('deliveryType', ['instant']),
      facet('game', ['valorant']),
      facet('accountType', ['ranked']),
      facet('gameServer', ['metin2-pvp-ada']),
    ],
  } as unknown as SearchResult['facets'];

  it('çip süzgecini açar ve kapatır; oyun ve diğer süzgeçler kalır, sayfa düşer', () => {
    const state: SearchState = { ...VALORANT, page: 3, priceMax: 5000 };
    const instant = gameChips(state, ATTRIBUTES, facets)[0]!;
    expect(instant).toMatchObject({ id: 'instant', active: false });
    expect(instant.next).toEqual({
      priceMax: 5000,
      attributes: { ...VALORANT.attributes, deliveryType: { values: ['instant'] } },
    });
    expect(toggleValue(instant.next, ATTRIBUTES, 'deliveryType', 'instant')).toEqual({
      ...VALORANT,
      priceMax: 5000,
    });
    const [, safe] = gameChips({ ...VALORANT, safePay: true }, ATTRIBUTES, facets);
    expect(safe).toMatchObject({ id: 'safePay', active: true, next: VALORANT });
  });

  it('türün alanı: PvP sunucusu varsa o, yoksa ilk seçimli alan; sonuç yoksa yalnızca bayraklar', () => {
    const ids = (value: SearchResult['facets'] | null) =>
      gameChips(VALORANT, ATTRIBUTES, value).map((chip) => chip.id);
    expect(ids(facets)).toEqual(['instant', 'safePay', 'store', 'gameServer:metin2-pvp-ada']);
    expect(ids({ ...facets, attributes: facets.attributes.slice(0, 3) })).toContain(
      'accountType:ranked',
    );
    expect(ids(null)).toEqual(['instant', 'safePay', 'store']);
  });

  it('çip aynı alanın diğer seçimlerine dokunmaz', () => {
    const state: SearchState = {
      attributes: { ...VALORANT.attributes, accountType: { values: ['ranked', 'smurf'] } },
    };
    const own = {
      ...facets,
      attributes: [facet('accountType', ['ranked', 'fresh'])],
    } as unknown as SearchResult['facets'];
    const chip = (id: string) => gameChips(state, ATTRIBUTES, own).find((item) => item.id === id)!;
    expect(chip('accountType:ranked').next.attributes.accountType).toEqual({ values: ['smurf'] });
    expect(chip('accountType:fresh').next.attributes.accountType).toEqual({
      values: ['ranked', 'smurf', 'fresh'],
    });
  });

  it('oyun seçilmeden sunucu çipi yok: türün kendi alanı görünür', () => {
    const ids = gameChips({ attributes: {} }, ATTRIBUTES, facets).map((chip) => chip.id);
    expect(ids).toEqual(['instant', 'safePay', 'store', 'accountType:ranked']);
  });

  it('başka aramadan gelen mağaza süzgeci görünür ve kapatılabilir', () => {
    const state: SearchState = { ...VALORANT, store: true, topRated: true, priceDrop: true };
    const chips = gameChips(state, ATTRIBUTES, null);
    expect(chips.map((chip) => chip.id)).toEqual([
      'instant',
      'safePay',
      'store',
      'topRated',
      'priceDrop',
    ]);
    expect(chips[3]!.next).toEqual({ ...VALORANT, store: true, priceDrop: true });
    // Mağaza kapanınca ona bağlı "fiyatı düşenler" de düşer.
    expect(chips[2]!.next).toEqual({ ...VALORANT, topRated: true });
  });

  it('varsayılan sıra adrese yazılmaz; metin varken önerilen önce', () => {
    expect(gameSorts({ ...VALORANT, sort: 'priceAsc', page: 2 })).toEqual([
      { sort: 'newest', active: false, next: VALORANT },
      { sort: 'priceAsc', active: true, next: { ...VALORANT, sort: 'priceAsc' } },
      { sort: 'priceDesc', active: false, next: { ...VALORANT, sort: 'priceDesc' } },
    ]);
    expect(gameSorts({ ...VALORANT, q: 'vp' })[0]).toMatchObject({
      sort: 'recommended',
      active: true,
    });
  });
});
