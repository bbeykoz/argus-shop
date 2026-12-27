import { SEARCH_START_TOPICS } from '@argus/config';
import { describe, expect, it } from 'vitest';
import type { CategoryNode, ListingCard } from './listing-api';
import {
  addSearch,
  discountPercent,
  parseSearches,
  RECENT_SEARCHES_MAX,
  START_LISTINGS,
  START_TOPICS,
  startListing,
  startTopics,
  storeStart,
  topicCandidates,
} from './search-start';

const money = (amountMinor: number) => ({ amountMinor, currency: 'TRY' as const });
const card = (id: string, patch: Partial<ListingCard> = {}): ListingCard => ({
  id,
  slug: 'renault-clio',
  title: 'Renault Clio',
  status: 'ACTIVE',
  price: money(100_00),
  cover: 'https://cdn.test/a.webp',
  place: ['Kadıköy', 'İstanbul'],
  safePayment: true,
  publishedAt: null,
  ...patch,
});
const node = (key: string, slug: string, children: CategoryNode[] = []): CategoryNode => ({
  id: `id-${key}`,
  key,
  name: key,
  slug,
  listingType: 'VEHICLE',
  icon: key.includes('.') ? null : 'car',
  children,
});
const tree = [
  node('vehicles', 'vasita', [node('vehicles.cars', 'otomobil')]),
  node('fashion', 'moda'),
];

describe('ana sayfa araması', () => {
  it('kategoriler ağaçtan: tam yol, kökün simgesi; markette olmayan atlanır', () => {
    expect(topicCandidates(tree)).toEqual([
      { id: 'id-vehicles.cars', name: 'vehicles.cars', icon: 'car', path: ['vasita', 'otomobil'] },
      { id: 'id-fashion', name: 'fashion', icon: 'car', path: ['moda'] },
    ]);
    expect(new Set(SEARCH_START_TOPICS).size).toBe(SEARCH_START_TOPICS.length);
  });

  it('ilansız kategori düşer; en fazla dört kategori, ikişer ilan', () => {
    const [cars] = topicCandidates(tree);
    const result = (total: number, ids: string[]) => ({ total, items: ids.map((id) => card(id)) });
    const topics = startTopics([
      [cars!, null],
      [cars!, result(0, [])],
      ...Array.from({ length: 6 }, () => [cars!, result(12, ['a', 'b', 'c'])] as const),
    ]);
    expect(topics).toHaveLength(START_TOPICS);
    expect(topics[0]!.count).toBe(12);
    expect(topics[0]!.listings.map((l) => l.id)).toEqual(['a', 'b'].slice(0, START_LISTINGS));
  });
});

describe('mağaza araması', () => {
  it('indirimdeki ürün önerilenlerde yinelenmez', () => {
    const drop = card('d', { previousPrice: money(200_00) });
    const start = storeStart({ stores: [], popular: [drop, card('p')], drops: [drop] });
    expect(start.popular.map((l) => l.id)).toEqual(['p']);
    expect(start.drops.map((l) => l.id)).toEqual(['d']);
  });

  it('satır için gereken alanlar taşınır; indirim yüzdesi aşağı yuvarlanır', () => {
    expect(startListing(card('a', { place: [] }))).toEqual({
      id: 'a',
      slug: 'renault-clio',
      title: 'Renault Clio',
      price: money(100_00),
      previousPrice: null,
      cover: 'https://cdn.test/a.webp',
      place: null,
    });
    expect(startListing(card('a')).place).toBe('Kadıköy');
    expect(discountPercent({ price: money(200_00), previousPrice: money(299_00) })).toBe(33);
    expect(discountPercent({ price: money(80_00), previousPrice: money(100_00) })).toBe(20);
    expect(discountPercent({ price: money(90_00), previousPrice: money(100_00) })).toBe(10);
    expect(discountPercent({ price: money(200_00), previousPrice: null })).toBeNull();
    expect(discountPercent({ price: null, previousPrice: money(1) })).toBeNull();
    expect(discountPercent({ price: money(300_00), previousPrice: money(299_00) })).toBeNull();
    expect(discountPercent({ price: money(29_900), previousPrice: money(29_999) })).toBeNull();
  });
});

describe('son aramalar', () => {
  it('yeni arama başa gelir, yineleme ve fazlası düşer', () => {
    expect(addSearch(['clio', 'bmw'], '  BMW ')).toEqual(['BMW', 'clio']);
    expect(addSearch(['clio'], '   ')).toEqual(['clio']);
    const many = Array.from({ length: RECENT_SEARCHES_MAX }, (_, i) => `arama ${i}`);
    expect(addSearch(many, 'yeni')).toHaveLength(RECENT_SEARCHES_MAX);
    expect(addSearch(many, 'yeni')[0]).toBe('yeni');
  });

  it('bozuk kayıt yok sayılır', () => {
    expect(parseSearches(null)).toEqual([]);
    expect(parseSearches('{')).toEqual([]);
    expect(parseSearches('{"a":1}')).toEqual([]);
    expect(parseSearches('["clio",1,"","  bmw "]')).toEqual(['clio', 'bmw']);
  });
});
