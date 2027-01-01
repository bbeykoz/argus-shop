import { describe, expect, it } from 'vitest';
import {
  outfitProducts,
  outfitQuery,
  outfitSavings,
  outfitState,
  priceOf,
  priceRange,
  shuffleOutfit,
  type OutfitOffer,
  type OutfitProduct,
  type OutfitRail,
} from './outfits';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const product = (n: number, price: number, store = 'lodos'): OutfitProduct => ({
  id: id(n),
  slug: `urun-${n}`,
  title: `Ürün ${n}`,
  cover: null,
  price: { amountMinor: price, currency: 'TRY' },
  store: { slug: store, name: store },
});
const RAILS: readonly OutfitRail[] = [
  { slot: 'top', products: [product(1, 100), product(2, 300)] },
  { slot: 'bottom', products: [product(3, 200), product(4, 500)] },
  { slot: 'shoes', products: [product(5, 400), product(6, 900, 'adim')] },
];
const START = { picks: { top: id(1), bottom: id(3), shoes: id(5) }, without: [] };
const offer = (extra: Partial<OutfitOffer> = {}): OutfitOffer => ({
  id: 'k1',
  kind: 'BUY_PAY',
  minQuantity: 3,
  payQuantity: 2,
  percentBps: null,
  category: null,
  store: { slug: 'lodos', name: 'lodos' },
  ...extra,
});

describe('kombin', () => {
  it('adresten okunur ve adrese aynen yazılır; bozuk değer yok sayılır', () => {
    const query = { for: 'men', top: id(1), shoes: id(5), without: 'outer' };
    expect(outfitQuery(outfitState(query))).toEqual(query);
    expect(outfitState({ for: 'x', top: 'x', bottom: [id(1)], without: 'top,uzay' })).toEqual({
      style: 'women',
      picks: {},
      without: [],
    });
  });

  it('kombinin ürünleri, toplamı ve bütçe çubuğunun uçları', () => {
    expect(priceOf(outfitProducts(RAILS, START))).toBe(700);
    expect(priceRange(RAILS, [])).toEqual({ min: 700, max: 1_700 });
    expect(priceRange(RAILS, ['shoes'])).toEqual({ min: 300, max: 800 });
  });

  it('karıştırma kilitli parçayı değiştirmez ve bütçeyi aşmaz', () => {
    for (const seed of [0, 0.3, 0.6, 0.99]) {
      let n = seed;
      const random = () => (n = (n * 7 + 0.13) % 1);
      const picks = shuffleOutfit(RAILS, START, {
        locked: new Set(['top']),
        budget: 1_100,
        random,
      });
      expect(picks.top).toBe(id(1));
      const items = outfitProducts(RAILS, { picks, without: [] });
      expect(items).toHaveLength(3);
      expect(priceOf(items)).toBeLessThanOrEqual(1_100);
    }
  });

  it('karıştırma aynı kombini geri vermez', () => {
    const draws = [0, 0, 0, 0.9, 0, 0];
    const random = () => draws.shift() ?? 0;
    const picks = shuffleOutfit(RAILS, START, { locked: new Set(), budget: null, random });
    expect(picks).toEqual({ top: id(2), bottom: id(3), shoes: id(5) });
  });

  it('hiçbir kombin bütçeye sığmazsa en ucuzu', () => {
    const state = { picks: { top: id(2), bottom: id(4), shoes: id(6) }, without: [] };
    expect(shuffleOutfit(RAILS, state, { locked: new Set(), budget: 1 })).toEqual(START.picks);
  });

  it('aynı mağazanın parçaları kampanyaya girer; başka mağazanınki ve kapsam dışı girmez', () => {
    const items = outfitProducts(RAILS, START);
    expect(outfitSavings([offer()], 'women', items)).toEqual([{ offer: offer(), saved: 100 }]);
    expect(outfitSavings([offer({ category: { key: 'fashion' } })], 'women', items)[0]?.saved).toBe(
      100,
    );
    expect(outfitSavings([offer({ category: { key: 'fashion.women' } })], 'women', items)).toEqual(
      [],
    );
    const other = outfitProducts(RAILS, { ...START, picks: { ...START.picks, shoes: id(6) } });
    expect(outfitSavings([offer()], 'women', other)).toEqual([]);
  });

  it('bir mağazanın en çok kazandıran kampanyası yazılır', () => {
    const half = offer({
      id: 'k2',
      kind: 'QUANTITY',
      minQuantity: 2,
      payQuantity: null,
      percentBps: 5_000,
    });
    const savings = outfitSavings([offer(), half], 'women', outfitProducts(RAILS, START));
    expect(savings).toEqual([{ offer: half, saved: 350 }]);
  });
});
