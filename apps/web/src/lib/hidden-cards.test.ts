import { describe, expect, it } from 'vitest';
import {
  hiddenCookie,
  hiddenInCookies,
  hideBrand,
  hideListing,
  isHidden,
  MAX_HIDDEN_LISTINGS,
  NOTHING,
  parseHidden,
  showAgain,
  visibleCards,
} from './hidden-cards';

const A = '019b7a11-0000-7000-8000-00000000000a';
const B = '019b7a11-0000-7000-8000-00000000000b';

describe('ana sayfada gizlenenler', () => {
  it('ürün ve marka çereze yazılır, geri okunur', () => {
    const hidden = hideBrand(hideListing(NOTHING, A), ' Beko & Ülker ');
    const raw = hiddenInCookies(`x=1; ${hiddenCookie(hidden).split(';')[0]!}`);
    expect(raw).not.toMatch(/[;, ]/);
    expect(parseHidden(raw)).toEqual(hidden);
    expect(isHidden(hidden, { id: A })).toBe(true);
    expect(isHidden(hidden, { id: B, brand: 'BEKO & ülker' })).toBe(true);
    expect(isHidden(hidden, { id: B, brand: 'Zara' })).toBe(false);
    expect(isHidden(hidden, { id: B })).toBe(false);
  });

  it('geri alınca ürün de marka da görünür; boş kalınca çerez silinir', () => {
    const hidden = hideBrand(hideListing(NOTHING, A), 'Zara');
    expect(showAgain(hidden, { id: A, brand: 'Zara' })).toEqual(NOTHING);
    expect(hiddenCookie(NOTHING)).toContain('Max-Age=0');
  });

  it('sınır dolunca en eski düşer', () => {
    let hidden = NOTHING;
    for (let i = 0; i <= MAX_HIDDEN_LISTINGS; i += 1) {
      hidden = hideListing(hidden, `x-${i.toString(16).padStart(12, '0')}`);
    }
    expect(hidden.listings).toHaveLength(MAX_HIDDEN_LISTINGS);
    expect(hidden.listings[0]).toBe('000000000001');
  });

  it('bozuk çerez sayfayı düşürmez', () => {
    expect(parseHidden('zz.1~%E0%A4%A,zara')).toEqual({ listings: [], brands: ['zara'] });
    expect(parseHidden(undefined)).toBe(NOTHING);
  });

  it('rafta gizlenenin yerine sıradaki gelir', () => {
    const cards = [{ id: A, facts: { brand: 'Zara' } }, { id: B }, { id: `${B}c` }];
    const hidden = hideBrand(NOTHING, 'zara');
    expect(visibleCards(cards, hidden, 1).map((c) => c.id)).toEqual([B]);
    expect(visibleCards(cards, NOTHING)).toHaveLength(3);
  });
});
