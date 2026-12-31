import { offerBounds, referencePrice } from './favorite-offer-rules.js';

const change = (oldPriceMinor: bigint, newPriceMinor: bigint) => ({ oldPriceMinor, newPriceMinor });

describe('referencePrice', () => {
  it('yakın geçmişteki en düşük fiyatı alır; şişirilen fiyat indirim sayılmaz', () => {
    expect(referencePrice(100_000n, [])).toBe(100_000n);
    expect(referencePrice(150_000n, [change(100_000n, 150_000n)])).toBe(100_000n);
    expect(referencePrice(80_000n, [change(100_000n, 80_000n)])).toBe(80_000n);
    expect(referencePrice(90_000n, [change(0n, 90_000n)])).toBe(90_000n);
  });
});

describe('offerBounds', () => {
  const rules = { minDiscountBps: 500, maxDiscountBps: 5000 };
  it('en az ve en çok indirimi tutara çevirir', () => {
    expect(offerBounds(100_000n, rules)).toEqual({ min: 50_000, max: 95_000 });
    // Tek sayıda kuruş: en çok indirim aşılmaz.
    expect(offerBounds(101n, rules)).toEqual({ min: 51, max: 95 });
  });
  it('aralık kalmayan küçük fiyatta özel fiyat yok', () => {
    expect(offerBounds(1n, rules)).toBeNull();
    expect(offerBounds(0n, rules)).toBeNull();
  });
});
