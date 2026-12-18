import type { ListingCard, SearchResult } from '../lib/api/listing-types';

export function card(n: number, overrides: Partial<ListingCard> = {}): ListingCard {
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    slug: `ilan-${n}`,
    title: `İlan ${n}`,
    status: 'ACTIVE',
    price: { amountMinor: n * 100_00, currency: 'TRY' },
    cover: null,
    place: ['Kadıköy', 'İstanbul'],
    safePayment: n % 2 === 0,
    publishedAt: '2026-12-01T10:00:00.000Z',
    ...overrides,
  };
}

export function result(
  items: readonly ListingCard[],
  overrides: Partial<SearchResult> = {},
): SearchResult {
  return {
    total: { value: items.length, exact: true },
    items,
    nextCursor: null,
    facets: { categories: [], price: { min: null, max: null }, attributes: [] },
    ...overrides,
  };
}
