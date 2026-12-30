import { describe, expect, it, vi } from 'vitest';
import { SellerSummaryService, summaryDays } from './seller-summary.service.js';

const NOW = new Date('2026-12-17T10:00:00Z');
const L1 = '0193a000-0000-7000-8000-000000000001';
const L2 = '0193a000-0000-7000-8000-000000000002';
const auth = { market: 'TR', userId: '0193a000-0000-7000-8000-0000000000aa' } as never;
const counts = (views: bigint, conversations = 0n, orders = 0n, netMinor = 0n) => ({
  views,
  favorites: 1n,
  conversations,
  orders,
  netMinor,
});

function setup() {
  const queries: { sql: string; values: unknown[] }[] = [];
  const db = {
    $queryRaw: vi.fn(async (query: { sql: string; values: unknown[] }) => {
      queries.push(query);
      if (query.sql.includes('totals AS')) {
        return [
          {
            id: L1,
            title: 'Telefon',
            status: 'ACTIVE',
            priceMinor: 150_000n,
            currency: 'TRY',
            photos: 4n,
            ...counts(60n),
          },
          {
            id: L2,
            title: 'İlan',
            status: 'SOLD',
            priceMinor: null,
            currency: 'TRY',
            photos: 0n,
            ...counts(3n, 1n, 1n, 90_000n),
          },
        ];
      }
      return [
        { day: '2026-12-17', ...counts(40n, 1n, 1n, 90_000n) },
        { day: '2026-12-11', ...counts(20n) },
        // Önceki dönem (04.12–10.12).
        { day: '2026-12-10', ...counts(30n) },
      ];
    }),
    listingPhoto: { findMany: vi.fn(async () => [{ listingId: L1, publicKey: 'p/1' }]) },
  };
  const storage = { publicUrl: (key: string) => `https://cdn/${key}` };
  return {
    service: new SellerSummaryService({ db: () => db } as never, storage as never),
    queries,
  };
}

describe('SellerSummaryService', () => {
  it('dönem toplamı, önceki döneme göre değişim ve boş günleriyle günlük seri', async () => {
    const { service } = setup();
    const result = await service.summary(auth, '7', NOW);
    expect(result).toMatchObject({
      enabled: true,
      days: 7,
      currency: 'TRY',
      range: { from: '2026-12-11', to: '2026-12-17' },
      totals: { views: 60, favorites: 2, conversations: 1, orders: 1, netMinor: 90_000 },
      change: { views: 10_000, favorites: 10_000, conversations: null, netMinor: null },
    });
    if (!result.enabled) throw new Error('kapalı');
    expect(result.daily).toHaveLength(7);
    expect(result.daily[1]).toEqual({
      day: '2026-12-12',
      views: 0,
      favorites: 0,
      conversations: 0,
      orders: 0,
      netMinor: 0,
    });
    expect(result.listings).toEqual([
      expect.objectContaining({
        id: L1,
        price: { amountMinor: 150_000, currency: 'TRY' },
        views: 60,
        tip: 'PRICE',
      }),
      expect.objectContaining({ id: L2, price: null, cover: null, tip: null }),
    ]);
    expect(result.listings[0]?.cover).toContain('https://cdn/p/1');
  });

  it('sorgu yalnızca oturum sahibinin kayıtlarına bakar', async () => {
    const { service, queries } = setup();
    await service.summary(auth, undefined, NOW);
    expect(queries).toHaveLength(2);
    for (const { sql, values } of queries) {
      expect(sql.match(/"sellerId" = /g)!.length).toBeGreaterThanOrEqual(4);
      expect(values).toContain('0193a000-0000-7000-8000-0000000000aa');
    }
  });

  it('dönem yalnızca 7, 30 ya da 90 gündür', () => {
    expect(summaryDays('90', 30)).toBe(90);
    expect(summaryDays('365', 30)).toBe(30);
    expect(summaryDays(undefined, 30)).toBe(30);
    expect(summaryDays(['7'], 30)).toBe(7);
  });
});
