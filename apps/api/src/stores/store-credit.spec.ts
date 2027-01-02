import type { StoresConfig } from '@argus/config';
import { describe, expect, it } from 'vitest';
import { MemoryDb } from '../../test/memory-db.js';
import type { Prisma } from '../generated/prisma/client.js';
import { creditCycle, creditSources, remainingCredits, spendCredit } from './store-credit.js';

const config: StoresConfig = {
  freeQuotas: { vehicles: 3 },
  plans: [
    {
      code: 'gallery',
      onSale: true,
      categories: ['vehicles'],
      quotas: { vehicles: 100 },
      periods: [{ months: 1, priceMinor: 1000 }],
      monthlyCreditMinor: 500,
      seats: 5,
    },
    {
      code: 'wide',
      onSale: true,
      categories: ['vehicles', 'digital'],
      quotas: {},
      periods: [{ months: 1, priceMinor: 1000 }],
      monthlyCreditMinor: 300,
      seats: 0,
    },
    {
      code: 'plain',
      onSale: true,
      categories: ['vehicles'],
      quotas: {},
      periods: [{ months: 1, priceMinor: 1000 }],
      monthlyCreditMinor: 0,
      seats: 0,
    },
  ],
  reminderDays: 7,
  renewLeadDays: 1,
  inviteDays: 7,
  signals: { topRatedMin: 4.5, fastShippingHours: 24, cacheMinutes: 15 },
  stock: { max: 1000, maxQuantityPerOrder: 10, maxVariants: 60, lowAt: 5 },
  bulkUpload: { maxRows: 500, maxDrafts: 500, priceWarnPercent: 50 },
  bestSellers: { windowDays: 90 },
  priceDrop: { windowDays: 14, referenceDays: 30, minHeldDays: 7, minPercent: 5 },
};

const at = (iso: string) => new Date(iso);
const sub = (
  plan: string,
  startsAt: string,
  endsAt: string,
  cancelledAt: string | null = null,
) => ({
  plan,
  startsAt: at(startsAt),
  endsAt: at(endsAt),
  cancelledAt: cancelledAt ? at(cancelledAt) : null,
});

describe('mağaza kredisi', () => {
  it('kredi ayı abonelik başlangıcından takvim ayı; ay sonu kırpılır', () => {
    expect(creditCycle(at('2027-01-15T10:00:00Z'), at('2027-01-20T00:00:00Z'))).toEqual({
      start: at('2027-01-15T10:00:00Z'),
      end: at('2027-02-15T10:00:00Z'),
    });
    expect(creditCycle(at('2027-01-15T10:00:00Z'), at('2027-03-15T10:00:00Z'))).toEqual({
      start: at('2027-03-15T10:00:00Z'),
      end: at('2027-04-15T10:00:00Z'),
    });
    // 31 Ocak + 1 ay = 28 Şubat; 2 Mart o ayın içinde.
    expect(creditCycle(at('2027-01-31T00:00:00Z'), at('2027-03-02T00:00:00Z'))).toEqual({
      start: at('2027-02-28T00:00:00Z'),
      end: at('2027-03-31T00:00:00Z'),
    });
    // Ayın başlangıç gününden önce: önceki ay.
    expect(creditCycle(at('2027-01-15T10:00:00Z'), at('2027-02-15T09:00:00Z')).start).toEqual(
      at('2027-01-15T10:00:00Z'),
    );
    // Başlangıçtan önce (saat kayması): ilk ay.
    expect(creditCycle(at('2027-01-15T10:00:00Z'), at('2027-01-15T09:00:00Z')).start).toEqual(
      at('2027-01-15T10:00:00Z'),
    );
  });

  it('kaynaklar: etkin, kategoriyi kapsayan ve kredisi olan planlar; önce biten önce', () => {
    const now = at('2027-02-01T00:00:00Z');
    const sources = creditSources(
      config,
      [
        sub('gallery', '2027-01-10T00:00:00Z', '2027-04-10T00:00:00Z'),
        sub('wide', '2027-01-20T00:00:00Z', '2027-02-05T00:00:00Z'),
        sub('plain', '2027-01-01T00:00:00Z', '2027-06-01T00:00:00Z'),
        sub('removed', '2027-01-01T00:00:00Z', '2027-06-01T00:00:00Z'),
        sub('gallery', '2026-01-01T00:00:00Z', '2027-01-01T00:00:00Z'),
      ],
      'vehicles',
      now,
    );
    expect(sources).toEqual([
      // Abonelik ay bitmeden biter: kredi de onunla.
      {
        plan: 'wide',
        start: at('2027-01-20T00:00:00Z'),
        end: at('2027-02-05T00:00:00Z'),
        amountMinor: 300n,
      },
      {
        plan: 'gallery',
        start: at('2027-01-10T00:00:00Z'),
        end: at('2027-02-10T00:00:00Z'),
        amountMinor: 500n,
      },
    ]);
    expect(
      creditSources(
        config,
        [sub('gallery', '2027-01-10T00:00:00Z', '2027-04-10T00:00:00Z')],
        'digital',
        now,
      ),
    ).toEqual([]);
    expect(
      creditSources(
        config,
        [sub('gallery', '2027-01-10T00:00:00Z', '2027-04-10T00:00:00Z', '2027-01-30T00:00:00Z')],
        'vehicles',
        now,
      ),
    ).toEqual([]);
  });

  it('harcama: alımı tamamen karşılayan ilk kaynak, kilitli; kalan doğru hesaplanır', async () => {
    const db = new MemoryDb();
    const tx = db as unknown as Prisma.TransactionClient;
    const now = at('2027-02-01T00:00:00Z');
    const sources = creditSources(
      config,
      [
        sub('gallery', '2027-01-10T00:00:00Z', '2027-04-10T00:00:00Z'),
        sub('wide', '2027-01-20T00:00:00Z', '2027-02-05T00:00:00Z'),
      ],
      'vehicles',
      now,
    );
    const userId = '0190a000-0000-7000-8000-000000000001';

    expect(await remainingCredits(tx, userId, sources)).toEqual([
      { source: sources[0], remaining: 300n },
      { source: sources[1], remaining: 500n },
    ]);
    // 200 önce biten (wide) krediden.
    const first = await spendCredit(tx, userId, 'TRY', sources, 200n);
    // 400 wide'a sığmaz (kalan 100): gallery'den.
    const second = await spendCredit(tx, userId, 'TRY', sources, 400n);
    expect(first).not.toBe(second);
    expect(await remainingCredits(tx, userId, sources)).toEqual([
      { source: sources[0], remaining: 100n },
      { source: sources[1], remaining: 100n },
    ]);
    await expect(spendCredit(tx, userId, 'TRY', sources, 150n)).rejects.toMatchObject({
      key: 'listing.errors.creditInsufficient',
    });
    // Tek ayın kredisinden büyük alım hiçbir kaynağa sığmaz.
    await expect(spendCredit(tx, userId, 'TRY', sources, 600n)).rejects.toMatchObject({
      key: 'listing.errors.creditInsufficient',
    });
    expect(db.storeCreditGrant.rows).toHaveLength(2);
    expect(await remainingCredits(tx, userId, [])).toEqual([]);
  });
});
