import type { Market } from '@argus/types';
import type { PublicListing } from '../lib/api/listing-types';
import type { RecentStore } from '../lib/recently-viewed';

/** Son gezilenler ve satıcı ekranı testlerinin ilanı. */
export const LISTING: PublicListing = {
  id: '0193a5b2-7c1e-7f00-8a00-000000000001',
  slug: 'temiz-bisiklet',
  status: 'ACTIVE',
  title: 'Temiz bisiklet',
  description: 'Az kullanıldı.',
  originalLocale: 'tr',
  category: { id: 'c1', listingType: 'PHYSICAL', path: [{ id: 'c1', name: 'Bisiklet' }] },
  attributes: [],
  price: { amountMinor: 900_00, currency: 'TRY' },
  previousPrice: null,
  negotiable: false,
  swap: false,
  safePayment: true,
  deposit: null,
  location: {
    path: [
      { id: 'p1', name: 'İstanbul' },
      { id: 'p2', name: 'Kadıköy' },
    ],
    neighborhood: 'Moda',
  },
  seller: {
    id: 'tr_s1',
    displayName: 'Mehmet',
    avatarUrl: null,
    type: 'INDIVIDUAL',
    memberSince: '2025-01-10T10:00:00.000Z',
    badges: [],
  },
  photos: [
    {
      id: 'f1',
      thumb: 'https://cdn.test/1t',
      medium: 'https://cdn.test/1m',
      large: 'https://cdn.test/1l',
      width: 800,
      height: 600,
    },
  ],
  publishedAt: '2026-12-01T10:00:00.000Z',
};

export function memoryRecentStore(initial: Partial<Record<Market, string>> = {}) {
  const data: Partial<Record<Market, string>> = { ...initial };
  const store: RecentStore = {
    read: jest.fn(async (market: Market) => data[market] ?? null),
    write: jest.fn(async (market: Market, raw: string) => {
      data[market] = raw;
    }),
  };
  return { store, data };
}
