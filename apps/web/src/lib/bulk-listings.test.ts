import { describe, expect, it } from 'vitest';
import {
  adjustPrice,
  applicable,
  BULK_MAX,
  bulkIds,
  bulkPrices,
  parsePercent,
  type BulkItem,
} from './bulk-listings';

const A = '0193a000-0000-7000-8000-000000000001';
const B = '0193a000-0000-7000-8000-000000000002';
const C = '0193a000-0000-7000-8000-000000000003';
const items: BulkItem[] = [
  { id: A, title: 'Telefon', priceMinor: 100_000, actions: ['edit', 'deactivate', 'sold'] },
  { id: B, title: 'İş ilanı', priceMinor: null, actions: ['edit', 'renew', 'deactivate'] },
  { id: C, title: 'Satıldı', priceMinor: 5_000, actions: [] },
];

describe('toplu ilan işlemleri', () => {
  it('işlem yalnızca seçili ve uygun ilanlara uygulanır', () => {
    const all = new Set([A, B, C]);
    expect(applicable(items, all, 'deactivate').map((i) => i.id)).toEqual([A, B]);
    expect(applicable(items, all, 'renew').map((i) => i.id)).toEqual([B]);
    expect(applicable(items, new Set([B]), 'sold')).toEqual([]);
    // Fiyatsız ve düzenlenemeyen ilanın fiyatı değişmez.
    expect(applicable(items, all, 'price').map((i) => i.id)).toEqual([A]);
  });

  it('yüzde tam sayıdır; indirim en çok 90, artış en çok 200', () => {
    expect(parsePercent('10', 'down')).toBe(10);
    expect(parsePercent(' 200 ', 'up')).toBe(200);
    expect(parsePercent('95', 'down')).toBeNull();
    expect(parsePercent('0', 'up')).toBeNull();
    expect(parsePercent('-5', 'up')).toBeNull();
    expect(parsePercent('1,5', 'up')).toBeNull();
    expect(parsePercent('', 'up')).toBeNull();
  });

  it('yeni fiyat 100 birimin üstünde tam birime yuvarlanır', () => {
    expect(adjustPrice(149_900, 10, 'down')).toBe(134_900);
    expect(adjustPrice(100_000, 15, 'up')).toBe(115_000);
    expect(adjustPrice(1_999, 10, 'down')).toBe(1_799);
    expect(adjustPrice(1, 90, 'down')).toBe(1);
  });

  it('istemciden gelen değerler ayıklanır', () => {
    expect(bulkIds([A, A, 'x', 3])).toEqual([A]);
    expect(bulkIds('x')).toEqual([]);
    expect(bulkIds(Array.from({ length: 30 }, (_, i) => A.slice(0, -2) + (10 + i)))).toHaveLength(
      BULK_MAX,
    );
    expect(
      bulkPrices([
        { id: A, priceMinor: 100, extra: 1 },
        { id: B, priceMinor: 1.5 },
        { id: 'x', priceMinor: 100 },
        { id: C, priceMinor: -1 },
        null,
      ]),
    ).toEqual([{ id: A, priceMinor: 100 }]);
    expect(bulkPrices(null)).toEqual([]);
  });
});
