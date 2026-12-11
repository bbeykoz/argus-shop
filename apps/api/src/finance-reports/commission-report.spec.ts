import { createTranslator } from '@argus/i18n';
import { describe, expect, it, vi } from 'vitest';
import { commissionReport } from './commission-report.js';

const O1 = '0193a5b2-7c1e-7f00-8a00-000000000001';
const O2 = '0193a5b2-7c1e-7f00-8a00-000000000002';
const S1 = '0193a5b2-7c1e-7f00-8a00-000000000011';
const S2 = '0193a5b2-7c1e-7f00-8a00-000000000012';
const L1 = '0193a5b2-7c1e-7f00-8a00-000000000021';
const L2 = '0193a5b2-7c1e-7f00-8a00-000000000022';
const C1 = '0193a5b2-7c1e-7f00-8a00-000000000031';

describe('komisyon raporu', () => {
  it('defterden sipariş satırları, net/KDV ayrımı ve kategori özeti', async () => {
    const db = {
      $queryRaw: vi.fn(async () => [
        { orderId: O1, day: '2026-12-10', commission: 12_000n },
        { orderId: O2, day: '2026-12-11', commission: 6_000n },
        { orderId: O1, day: '2026-12-11', commission: -6_000n },
        { orderId: null, day: '2026-12-11', commission: 1_200n },
      ]),
      order: {
        findMany: vi.fn(async () => [
          {
            id: O1,
            listingId: L1,
            listingTitle: 'Bot',
            sellerId: S1,
            fulfillment: 'SHIPPING',
            itemMinor: 240_000n,
          },
          {
            id: O2,
            listingId: L2,
            listingTitle: 'Kod',
            sellerId: S2,
            fulfillment: 'DIGITAL',
            itemMinor: 120_000n,
          },
        ]),
      },
      listing: {
        findMany: vi.fn(async () => [
          { id: L1, categoryId: C1 },
          { id: L2, categoryId: C1 },
        ]),
      },
      user: {
        findMany: vi.fn(async () => [
          { id: S1, type: 'INDIVIDUAL', profile: { displayName: 'Ayşe' }, business: null },
          {
            id: S2,
            type: 'BUSINESS',
            profile: { displayName: 'Mağaza' },
            business: { legalName: 'Örnek Ltd', status: 'APPROVED' },
          },
        ]),
      },
      translation: {
        findMany: vi.fn(async () => [
          { entityId: C1, field: 'name', locale: 'tr', value: 'Ayakkabı' },
        ]),
      },
      category: { findMany: vi.fn(async () => [{ id: C1, key: 'fashion.shoes' }]) },
    };
    const output = await commissionReport({
      db: db as never,
      market: 'TR',
      locale: 'tr',
      t: createTranslator('tr'),
      fromDay: '2026-12-10',
      toDay: '2026-12-11',
      timeZone: 'Europe/Istanbul',
    });
    expect(output.rowCount).toBe(4);
    const [summary, detail] = output.sheets;
    expect(detail!.rows[0]).toEqual([
      '2026-12-10',
      `tr_${O1}`,
      'Bot',
      'Ayakkabı',
      `tr_${S1}`,
      'Ayşe',
      'Bireysel',
      'Kargo',
      240_000,
      12_000,
      10_000,
      2_000,
    ]);
    expect(detail!.rows[3]).toEqual([
      '2026-12-11',
      'Siparişe bağlı olmayan',
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      1_200,
      1_000,
      200,
    ]);
    expect(summary!.rows).toEqual([
      ['Ayakkabı', 'Bireysel', 1, 240_000, 6_000, 5_000, 1_000],
      ['Ayakkabı', 'Kurumsal', 1, 120_000, 6_000, 5_000, 1_000],
      ['Siparişe bağlı olmayan', '', 0, 0, 1_200, 1_000, 200],
      ['Toplam', null, 2, 360_000, 13_200, 11_000, 2_200],
    ]);
  });
});
