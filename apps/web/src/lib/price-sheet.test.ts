import { describe, expect, it } from 'vitest';
import { byAttention, changeable, pricePercent, type PriceSheetProduct } from './price-sheet';

const money = (amountMinor: number) => ({ amountMinor, currency: 'TRY' as const });
const product = (overrides: Partial<PriceSheetProduct> = {}): PriceSheetProduct => ({
  line: 2,
  listingId: 'id',
  number: 1,
  code: '',
  title: 'Tişört',
  status: 'ACTIVE',
  price: { from: money(10_000), to: money(9_000) },
  stocks: [],
  large: false,
  applied: false,
  issues: [],
  ...overrides,
});
const issue = { line: 3, column: 'Yeni stok', code: 'stale' as const, now: 2 };

describe('toplu fiyat ve stok', () => {
  it('yüzde işaretiyle yazılır; küçük fark sıfır görünmez, eski fiyat yoksa yoktur', () => {
    expect(pricePercent(product())).toBe(-10);
    const to = (amountMinor: number) => ({
      price: { from: money(10_000), to: money(amountMinor) },
    });
    expect(pricePercent(to(10_010))).toBe(1);
    expect(pricePercent(to(25_000))).toBe(150);
    expect(pricePercent({ price: { from: null, to: money(1) } })).toBeNull();
    expect(pricePercent({ price: null })).toBeNull();
  });

  it('hatalı ürün hiç, büyük değişiklik yalnızca onayla uygulanır', () => {
    const products = [
      product({ line: 2 }),
      product({ line: 3, large: true }),
      product({ line: 4, issues: [issue] }),
    ];
    expect(changeable({ products }, false).map((p) => p.line)).toEqual([2]);
    expect(changeable({ products }, true).map((p) => p.line)).toEqual([2, 3]);
    expect(byAttention(products).map((p) => p.line)).toEqual([4, 3, 2]);
  });
});
