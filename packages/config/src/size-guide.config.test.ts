import { describe, expect, it } from 'vitest';
import { SIZE_GROUPS, sizeGroupsUnder, sizeGuideFor, suggestSize } from './size-guide.config.js';

describe('beden tablosu', () => {
  it('kaydedilen gruplar: dört tablo; üst kategoride altındakiler', () => {
    expect(SIZE_GROUPS.map((g) => g.guide.id)).toEqual([
      'womenClothing',
      'menClothing',
      'womenShoes',
      'menShoes',
    ]);
    expect(sizeGroupsUnder('fashion')).toHaveLength(4);
    expect(sizeGroupsUnder('fashion.shoes').map((g) => g.guide.id)).toEqual([
      'womenShoes',
      'menShoes',
    ]);
    expect(sizeGroupsUnder('fashion.women')).toEqual([]);
  });

  it('kategoriye göre tablo; iç giyimde ve çocukta yok', () => {
    expect(sizeGuideFor('fashion.women.dresses.dresses')?.id).toBe('womenClothing');
    expect(sizeGuideFor('fashion.men')?.id).toBe('menClothing');
    expect(sizeGuideFor('fashion.shoes.women.heels')?.id).toBe('womenShoes');
    expect(sizeGuideFor('fashion.shoes.men.sneakers')?.id).toBe('menShoes');
    for (const key of [
      'fashion.women.underwear.bras',
      'fashion.men.underwear.socks',
      'fashion.kids.girls.dresses',
      'fashion.womenswear',
      'secondHand.books',
    ]) {
      expect(sizeGuideFor(key), key).toBeNull();
    }
  });

  it('satırlar küçükten büyüğe, aralıklar bitişik', () => {
    for (const key of [
      'fashion.women',
      'fashion.men',
      'fashion.shoes.women',
      'fashion.shoes.men',
    ]) {
      const { rows, measures } = sizeGuideFor(key)!;
      for (const measure of measures) {
        rows.forEach((row, i) => {
          const [min, max] = row.cm[measure]!;
          expect(min, `${key} ${row.size} ${measure}`).toBeLessThan(max);
          if (i > 0) expect(min).toBe(rows[i - 1]!.cm[measure]![1]);
        });
      }
    }
  });

  it('ölçülerden beden: en büyük ölçü belirler', () => {
    const women = sizeGuideFor('fashion.women')!;
    expect(suggestSize(women, { chest: 86 })?.size).toBe('s');
    expect(suggestSize(women, { chest: 86, waist: 77 })?.size).toBe('l');
    expect(suggestSize(women, { chest: 60 })?.size).toBe('xs');
    expect(suggestSize(women, { hip: 140 })).toBeNull();
    expect(suggestSize(women, {})).toBeNull();
    expect(suggestSize(women, { chest: Number.NaN })).toBeNull();
    // 24,5 cm ayak: 39 numara (24,5 cm'ye kadar).
    expect(suggestSize(sizeGuideFor('fashion.shoes.women')!, { foot: 24.5 })?.size).toBe('39');
  });
});
