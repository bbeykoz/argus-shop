import { describe, expect, it } from 'vitest';
import type { ListingCard } from './listing-api';
import {
  clearedSearch,
  dropPercent,
  isStoreSearch,
  stockBadge,
  storeChips,
  storeRibbon,
  usesStoreCard,
} from './store-card';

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
    sales: 40,
    level: 'silver',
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

  it('stok rozeti: azalan adet ve tükendi; bol stokta ve tek üründe yok', () => {
    expect(stockBadge(card({ stock: { left: 3 } }))).toEqual({ left: 3 });
    expect(stockBadge(card({ stock: { left: 0 } }))).toEqual({ left: 0 });
    expect(stockBadge(card({ stock: { left: null } }))).toBeNull();
    expect(stockBadge(card({ stock: null }))).toBeNull();
    expect(stockBadge(card())).toBeNull();
  });

  it('indirim yüzdesi aşağı yuvarlanır; önceki fiyat yoksa ya da düşük değilse yok', () => {
    const money = (amountMinor: number, currency: 'TRY' | 'EUR' = 'TRY') => ({
      amountMinor,
      currency,
    });
    expect(dropPercent(card({ price: money(666), previousPrice: money(1000) }))).toBe(33);
    expect(dropPercent(card({ price: money(800), previousPrice: null }))).toBeNull();
    expect(dropPercent(card({ price: money(1000), previousPrice: money(1000) }))).toBeNull();
    expect(dropPercent(card({ price: null, previousPrice: money(1000) }))).toBeNull();
    expect(dropPercent(card({ price: money(8, 'EUR'), previousPrice: money(10) }))).toBeNull();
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
      ['priceDrop', false],
    ]);
    expect(chips[0]!.next).toEqual({ store: true, attributes: {} });
    expect(chips[1]!.next).toEqual({
      store: true,
      freeShipping: true,
      topRated: true,
      attributes: {},
    });
  });

  it('fiyatı düşenler çipi mağaza süzgecini de açar (API mağazasız kabul etmez)', () => {
    const chip = storeChips({ topRated: true, attributes: {} }).at(-1)!;
    expect(chip.next).toEqual({ topRated: true, store: true, priceDrop: true, attributes: {} });
    const open = storeChips({ store: true, priceDrop: true, attributes: {} }).at(-1)!;
    expect(open).toMatchObject({ active: true, next: { store: true, attributes: {} } });
  });

  it('mağaza araması: mağaza süzgeci ya da mağaza sinyali çipi', () => {
    expect(isStoreSearch({ attributes: {} })).toBe(false);
    expect(isStoreSearch({ freeShipping: true, attributes: {} })).toBe(false);
    expect(isStoreSearch({ store: true, attributes: {} })).toBe(true);
    expect(isStoreSearch({ topRated: true, attributes: {} })).toBe(true);
    expect(isStoreSearch({ fast: true, attributes: {} })).toBe(true);
  });
});

describe('clearedSearch', () => {
  it('metin, mağaza görünümü ve bölüm kalır; süzgeçler kalkar', () => {
    expect(
      clearedSearch({
        q: 'krem',
        store: true,
        department: 'cosmetics',
        fast: true,
        attributes: {},
      }),
    ).toEqual({ q: 'krem', store: true, department: 'cosmetics', attributes: {} });
  });

  it('fotoğraf araması süzgeçler temizlenince de kalır', () => {
    expect(clearedSearch({ like: 'f', fast: true, attributes: {} })).toEqual({
      like: 'f',
      attributes: {},
    });
  });

  it('seçilmemiş mağaza süzgecini eklemez', () => {
    expect(clearedSearch({ q: 'telefon', fast: true, attributes: {} })).toEqual({
      q: 'telefon',
      attributes: {},
    });
  });
});
