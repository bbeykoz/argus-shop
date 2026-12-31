import { describe, expect, it } from 'vitest';
import {
  cartRef,
  guestPut,
  parseCartRef,
  parseGuestCart,
  priceChange,
  putGuestLine,
  serializeGuestCart,
  type GuestLine,
} from './cart.js';

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const C = '00000000-0000-4000-8000-00000000000c';
const line = (listingId: string, quantity = 1): GuestLine => ({ listingId, quantity });

describe('girişsiz sepet satırları', () => {
  it('yazılan değer geri okunur', () => {
    const lines = [line(A), line(B, 3)];
    expect(parseGuestCart(serializeGuestCart(lines), 20)).toEqual(lines);
    expect(parseGuestCart('', 20)).toEqual([]);
    expect(parseGuestCart(null, 20)).toEqual([]);
  });

  it('bozuk, yinelenen ve sınırın üstündeki satır atılır', () => {
    const raw = `${A}.2~xx.1~${B}.0~${B}.101~${B}.1e1~${A}.5~${B}.4~${C}.1`;
    expect(parseGuestCart(raw, 2)).toEqual([line(A, 2), line(B, 4)]);
    expect(parseGuestCart('a'.repeat(5_000), 20)).toEqual([]);
  });

  it('aynı ürünün iki bedeni iki satırdır (ADR-0138)', () => {
    const small: GuestLine = { listingId: A, variantId: B, quantity: 1 };
    const large: GuestLine = { listingId: A, variantId: C, quantity: 2 };
    expect(parseGuestCart(serializeGuestCart([small, large]), 20)).toEqual([small, large]);
    expect(putGuestLine([small, large], cartRef(small), 0)).toEqual([large]);
    expect(putGuestLine([small], cartRef(large), 2)).toEqual([small, large]);
    expect(
      guestPut(
        [small],
        { reason: null, maxQuantity: 5 },
        { listingId: A, variantId: B, quantity: 2, mode: 'add', max: 20 },
      ),
    ).toEqual({ ok: true, lines: [{ ...small, quantity: 3 }] });
  });

  it('satır kimliği: ilan ya da ilan ve seçenek; bozuksa null', () => {
    expect(parseCartRef(A)).toEqual({ listingId: A });
    expect(parseCartRef(`${A}_${B}`)).toEqual({ listingId: A, variantId: B });
    for (const bad of ['', 'x', `${A}_`, `${A}_x`, `${A}_${B}_${C}`]) {
      expect(parseCartRef(bad), bad).toBeNull();
    }
  });

  it('en dolu sepet çereze sığar', () => {
    const full = Array.from({ length: 50 }, (_, i) => ({
      listingId: `${A.slice(0, -2)}${String(i).padStart(2, '0')}`,
      variantId: B,
      quantity: 100,
    }));
    const value = serializeGuestCart(full);
    expect(value.length).toBeLessThan(4_000);
    expect(parseGuestCart(value, 50)).toHaveLength(50);
  });

  it('adet yazılır, 0 satırı çıkarır, sıra korunur', () => {
    expect(putGuestLine([line(A), line(B)], A, 4)).toEqual([line(A, 4), line(B)]);
    expect(putGuestLine([line(A)], B, 1)).toEqual([line(A), line(B)]);
    expect(putGuestLine([line(A), line(B)], A, 0)).toEqual([line(B)]);
  });
});

describe('guestPut', () => {
  const fresh = { reason: null, maxQuantity: 5 };

  it('ekleme üstüne ekler, yazma değiştirir; ikisi de alınabilir en çok adette durur', () => {
    const put = (quantity: number, mode: 'add' | 'set') =>
      guestPut([line(A, 2)], fresh, { listingId: A, quantity, mode, max: 20 });
    expect(put(2, 'add')).toEqual({ ok: true, lines: [line(A, 4)] });
    expect(put(9, 'add')).toEqual({ ok: true, lines: [line(A, 5)] });
    expect(put(3, 'set')).toEqual({ ok: true, lines: [line(A, 3)] });
  });

  it('alınamayan ve bulunamayan ürün nedeniyle reddedilir', () => {
    const wanted = { listingId: B, quantity: 1, mode: 'add', max: 20 } as const;
    expect(guestPut([], { reason: 'payment.errors.ownListing', maxQuantity: 0 }, wanted)).toEqual({
      ok: false,
      reason: 'payment.errors.ownListing',
    });
    expect(guestPut([], undefined, wanted)).toEqual({
      ok: false,
      reason: 'payment.errors.listingUnavailable',
    });
  });

  it('dolu sepete yeni ürün girmez, eldekinin adedi artar', () => {
    const lines = [line(A), line(B)];
    const wanted = { quantity: 1, mode: 'add', max: 2 } as const;
    expect(guestPut(lines, fresh, { ...wanted, listingId: C })).toEqual({
      ok: false,
      reason: 'payment.errors.cartFull',
      max: 2,
    });
    expect(guestPut(lines, fresh, { ...wanted, listingId: B }).ok).toBe(true);
  });
});

describe('priceChange', () => {
  const TRY = (amountMinor: number) => ({ amountMinor, currency: 'TRY' as const });
  it('yön ve fark; aynı fiyat ve başka para biriminde yok', () => {
    expect(priceChange({ price: TRY(80), addedPrice: TRY(100) })).toEqual({
      direction: 'cheaper',
      amount: TRY(20),
    });
    expect(priceChange({ price: TRY(120), addedPrice: TRY(100) })?.direction).toBe('pricier');
    expect(priceChange({ price: TRY(100), addedPrice: TRY(100) })).toBeNull();
    expect(priceChange({ price: null, addedPrice: TRY(100) })).toBeNull();
    expect(
      priceChange({ price: { amountMinor: 1, currency: 'EUR' }, addedPrice: TRY(100) }),
    ).toBeNull();
  });
});
