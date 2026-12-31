import { getMarketConfig } from '@argus/config';
import { MARKETS } from '@argus/types';
import { describe, expect, it, vi } from 'vitest';
import { CATALOG, type SeedCategory } from '../catalog/seed/catalog.data.js';
import type { Database } from '../infra/database-router.js';
import {
  DEMO_REQUESTS,
  demoOffers,
  writeDemoRequests,
  type OfferListing,
} from './demo-requests.js';

const NOW = new Date('2027-04-06T09:00:00.000Z');
const PHONES = 'secondHand.electronics.phones';

const leaves = (nodes: readonly SeedCategory[]): string[] =>
  nodes.flatMap((node) => (node.children?.length ? leaves(node.children) : [node.key]));

const listing = (id: string, sellerId: string, priceMinor: bigint, categoryKey = PHONES) =>
  ({ id, sellerId, priceMinor, categoryKey }) satisfies OfferListing;

describe('örnek alım ilanları', () => {
  it('ilan verilebilen kategorilerde ve formun sınırları içinde', () => {
    const keys = new Set(leaves(CATALOG));
    for (const request of DEMO_REQUESTS) {
      expect(keys, request.category).toContain(request.category);
      for (const market of MARKETS) {
        const { titleMax, descriptionMax } = getMarketConfig(market).buyRequests;
        for (const [title, description] of Object.values(request.text)) {
          expect(title.length).toBeLessThanOrEqual(titleMax);
          expect(description.length).toBeLessThanOrEqual(descriptionMax);
        }
      }
    }
  });

  it('öneri aynı kategoriden, bütçeye uyan ve satıcı başına bir ilandır', () => {
    const request = { category: PHONES, budget: { TR: 100, BG: 10 }, offers: 2 };
    const listings = [
      listing('kendi', 'alici', 5_000n),
      listing('pahali', 's1', 20_000n),
      listing('baska', 's1', 5_000n, 'vehicles.cars'),
      listing('a', 's1', 11_000n),
      listing('b', 's1', 5_000n),
      listing('c', 's2', 9_000n),
      listing('d', 's3', 9_000n),
    ];
    const ids = (offers: number) =>
      demoOffers({ ...request, offers }, 'TR', 'alici', listings).map(({ id }) => id);
    expect(ids(2)).toEqual(['a', 'c']);
    expect(ids(0)).toEqual([]);
    expect(
      demoOffers({ category: PHONES, offers: 9 }, 'TR', 'alici', listings).map(({ id }) => id),
    ).toEqual(['pahali', 'c', 'd']);
  });

  it('kategorisi olanları yazar, bitmek üzere olanı yeniler', async () => {
    const createMany = vi.fn().mockResolvedValue({ count: 1 });
    const updateMany = vi.fn().mockResolvedValue({ count: 0 });
    const offers = vi.fn().mockResolvedValue({ count: 1 });
    const db = {
      buyRequest: { createMany, updateMany },
      buyRequestOffer: { createMany: offers },
    } as unknown as Pick<Database, 'buyRequest' | 'buyRequestOffer'>;
    const count = await writeDemoRequests(db, {
      market: 'BG',
      locale: 'bg',
      categories: [{ id: 'c-phones', key: PHONES }],
      places: [],
      listings: [listing('l1', 's1', 30_000n)],
      buyers: ['u1'],
      now: NOW,
    });
    expect(count).toBe(1);
    const row = createMany.mock.calls[0]![0].data;
    expect(row).toHaveLength(1);
    expect(row[0]).toMatchObject({
      buyerId: 'u1',
      categoryId: 'c-phones',
      placeId: null,
      locale: 'bg',
      budgetMinor: 42_000n,
      currency: 'EUR',
      expiresAt: new Date('2027-05-06T08:00:00.000Z'),
    });
    expect(offers.mock.calls[0]![0].data).toEqual([
      {
        requestId: row[0].id,
        listingId: 'l1',
        createdAt: new Date('2027-04-06T08:05:00.000Z'),
      },
    ]);
    expect(updateMany.mock.calls[0]![0].data).toEqual({
      createdAt: NOW,
      expiresAt: new Date('2027-05-06T09:00:00.000Z'),
    });
  });
});
