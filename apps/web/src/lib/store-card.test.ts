import { describe, expect, it } from 'vitest';
import type { ListingCard } from './listing-api';
import { isStoreSearch, storeChips, storeRibbon, usesStoreCard } from './store-card';

const card = (over: Partial<ListingCard> = {}): ListingCard => ({
  id: '1',
  slug: 'a',
  title: 'A',
  status: 'ACTIVE',
  price: null,
  cover: null,
  place: [],
  safePayment: false,
  publishedAt: null,
  store: {
    slug: 's',
    name: 'S',
    verified: true,
    rating: 4.8,
    reviewCount: 12,
    fast: false,
  },
  ...over,
});

describe('mağaza kartı', () => {
  it('kampanya şeridi: önce kargo bedava, sonra hızlı teslimat; hiçbiri yoksa boş', () => {
    expect(storeRibbon(card())).toEqual([]);
    expect(storeRibbon(card({ freeShipping: true }))).toEqual(['freeShipping']);
    const fast = { ...card().store!, fast: true };
    expect(storeRibbon(card({ store: fast }))).toEqual(['fast']);
    expect(storeRibbon(card({ freeShipping: true, store: fast }))).toEqual([
      'freeShipping',
      'fast',
    ]);
  });

  it('mağazası olmayan ilanda mağaza kartı çizilmez', () => {
    expect(usesStoreCard(card())).toBe(true);
    expect(usesStoreCard(card({ store: null }))).toBe(false);
  });
});

describe('hızlı süzgeç çipleri', () => {
  it('çip açıkken bağlantı kapatır, kapalıyken açar; sayfa başa döner', () => {
    const chips = storeChips({ store: true, freeShipping: true, page: 3, attributes: {} });
    expect(chips.map((c) => [c.key, c.active])).toEqual([
      ['freeShipping', true],
      ['topRated', false],
      ['safePay', false],
      ['fast', false],
    ]);
    expect(chips[0]!.next).toEqual({ store: true, attributes: {} });
    expect(chips[1]!.next).toEqual({
      store: true,
      freeShipping: true,
      topRated: true,
      attributes: {},
    });
  });

  it('mağaza araması: mağaza süzgeci ya da mağaza sinyali çipi', () => {
    expect(isStoreSearch({ attributes: {} })).toBe(false);
    expect(isStoreSearch({ freeShipping: true, attributes: {} })).toBe(false);
    expect(isStoreSearch({ store: true, attributes: {} })).toBe(true);
    expect(isStoreSearch({ topRated: true, attributes: {} })).toBe(true);
    expect(isStoreSearch({ fast: true, attributes: {} })).toBe(true);
  });
});
