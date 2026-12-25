import { describe, expect, it } from 'vitest';
import { nextInCart, priceChange } from './cart';

const money = (amountMinor: number) => ({ amountMinor, currency: 'TRY' as const });

describe('priceChange', () => {
  it('eklendiğinden beri ucuzlayan ve pahalanan ürün; değişmeyende yok', () => {
    expect(priceChange({ price: money(800), addedPrice: money(1_000) })).toEqual({
      direction: 'cheaper',
      amount: money(200),
    });
    expect(priceChange({ price: money(1_100), addedPrice: money(1_000) })).toEqual({
      direction: 'pricier',
      amount: money(100),
    });
    expect(priceChange({ price: money(1_000), addedPrice: money(1_000) })).toBeNull();
  });

  it('fiyatı kalkan veya para birimi değişen üründe karşılaştırma yok', () => {
    expect(priceChange({ price: null, addedPrice: money(1_000) })).toBeNull();
    expect(
      priceChange({ price: { amountMinor: 500, currency: 'EUR' }, addedPrice: money(1_000) }),
    ).toBeNull();
  });
});

describe('nextInCart', () => {
  it('yalnızca aynı ilanın olayı durumu değiştirir', () => {
    expect(nextInCart(false, 'a', { count: 1, added: 'a' })).toBe(true);
    expect(nextInCart(false, 'a', { count: 1, added: 'b' })).toBe(false);
    expect(nextInCart(true, 'a', { count: 0, removed: 'a' })).toBe(false);
    expect(nextInCart(true, 'a', { count: 3 })).toBe(true);
  });
});
