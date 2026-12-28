import { describe, expect, it } from 'vitest';
import {
  dealsApiPath,
  dealSaving,
  dealsQuery,
  dealsState,
  lastDealsPage,
  splitDeals,
} from './deals';

const money = (amountMinor: number, currency: 'TRY' | 'EUR' = 'TRY') => ({ amountMinor, currency });

describe('haftanın fırsatları adresi', () => {
  it('sekme ve sayfa; bozuk değer ilk sayfaya düşer', () => {
    expect(dealsState({ world: 'stores', page: '3' })).toEqual({ world: 'stores', page: 3 });
    expect(dealsState({})).toEqual({ world: null, page: 1 });
    for (const page of ['0', '-1', '1.5', 'x', '51']) expect(dealsState({ page }).page).toBe(1);
    expect(dealsState({ world: 'x' }).world).toBeNull();
    expect(dealsState({ world: ['stores', 'games'] }).world).toBeNull();
  });

  it('varsayılan değer adrese yazılmaz; API yolunda ikisi de var', () => {
    expect(dealsQuery({ world: null, page: 1 })).toEqual({});
    expect(dealsQuery({ world: 'games', page: 2 })).toEqual({ world: 'games', page: '2' });
    expect(dealsApiPath({ world: null, page: 1 })).toBe('/v1/search/deals?page=1&size=24');
    expect(dealsApiPath({ world: 'games', page: 2 })).toBe(
      '/v1/search/deals?page=2&size=24&world=games',
    );
  });

  it('son sayfa', () => {
    expect([0, 24, 25, 100_000].map(lastDealsPage)).toEqual([1, 1, 2, 50]);
  });
});

describe('splitDeals', () => {
  const items = [1, 2, 3, 4, 5, 6, 7];

  it('ilk sayfada ilk üçü kürsüye çıkar', () => {
    expect(splitDeals(items, 1)).toEqual({ podium: [1, 2, 3], rest: [4, 5, 6, 7] });
  });

  it('az fırsatta ve sonraki sayfalarda kürsü yok', () => {
    expect(splitDeals(items.slice(1), 1).podium).toEqual([]);
    expect(splitDeals(items, 2)).toEqual({ podium: [], rest: items });
  });
});

describe('dealSaving', () => {
  it('iki fiyatın farkı; düşüş yoksa null', () => {
    expect(dealSaving({ price: money(800), previousPrice: money(1000) })).toEqual(money(200));
    expect(dealSaving({ price: money(1000), previousPrice: money(1000) })).toBeNull();
    expect(dealSaving({ price: money(800), previousPrice: null })).toBeNull();
    expect(dealSaving({ price: money(800), previousPrice: money(1000, 'EUR') })).toBeNull();
  });
});
