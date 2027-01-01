import { describe, expect, it } from 'vitest';
import { OUTFIT_SLOTS, OUTFIT_STYLES, OUTFITS, outfitPlace } from './outfits.config.js';

describe('kombin parçaları', () => {
  it('bir kategori tek bir parçadadır', () => {
    const keys = OUTFIT_STYLES.flatMap((style) => OUTFIT_SLOTS.map((slot) => OUTFITS[style][slot]));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('ürünün yeri kategori yolundan bulunur; elbise ve çocuk giyim kombine girmez', () => {
    expect(
      outfitPlace(['fashion', 'fashion.men', 'fashion.men.tops', 'fashion.men.tops.shirts']),
    ).toEqual({ style: 'men', slot: 'top' });
    expect(outfitPlace(['fashion', 'fashion.bags', 'fashion.bags.bags'])).toEqual({
      style: 'women',
      slot: 'extra',
    });
    expect(outfitPlace(['fashion', 'fashion.women', 'fashion.women.dresses'])).toBeNull();
    expect(outfitPlace(['vehicles'])).toBeNull();
  });
});
