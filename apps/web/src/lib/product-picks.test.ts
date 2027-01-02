import { cartRef } from '@argus/types';
import { describe, expect, it } from 'vitest';
import { newPick, pickPrice, pickRef, withOptions } from './product-picks';

const ID = '11111111-1111-4111-8111-111111111111';
const SMALL = '22222222-2222-4222-8222-222222222222';
const product = {
  id: ID,
  title: 'Keten gömlek',
  cover: null,
  price: { amountMinor: 50_000, currency: 'TRY' as const },
};
const variants = {
  axes: [
    {
      key: 'size' as const,
      name: 'Beden',
      options: [
        { value: 's', label: 'S' },
        { value: 'm', label: 'M' },
      ],
    },
  ],
  items: [
    {
      id: SMALL,
      size: 's',
      color: '',
      price: { amountMinor: 55_000, currency: 'TRY' as const },
      max: 2,
      left: null,
    },
    { id: ID, size: 'm', color: '', price: null, max: 0, left: 0 },
  ],
  photos: {},
};

describe('pickRef', () => {
  it('seçenekler gelene kadar ve ürün kalktıysa eklenemez', () => {
    expect(pickRef(newPick(product))).toBeNull();
    expect(pickRef(withOptions(newPick(product), null))).toBeNull();
  });

  it('seçeneksiz ürün hemen hazırdır', () => {
    expect(pickRef(withOptions(newPick(product), { variants: null }))).toBe(
      cartRef({ listingId: ID }),
    );
  });

  it('beden seçilince hazır; tükenen beden hazır değil', () => {
    const pick = withOptions(newPick(product), { variants });
    expect(pickRef(pick)).toBeNull();
    expect(pickRef({ ...pick, selection: { size: 's' } })).toBe(
      cartRef({ listingId: ID, variantId: SMALL }),
    );
    expect(pickRef({ ...pick, selection: { size: 'm' } })).toBeNull();
    // Pahalı bedende paketin toplamı da değişir (ADR-0152).
    expect(pickPrice(pick).amountMinor).toBe(50_000);
    expect(pickPrice({ ...pick, selection: { size: 's' } }).amountMinor).toBe(55_000);
  });
});
