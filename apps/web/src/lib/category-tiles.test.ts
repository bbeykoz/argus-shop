import { describe, expect, it } from 'vitest';
import { tileSpans } from './category-tiles';

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

describe('tileSpans', () => {
  it('ilk iki karo büyük, on üç kategoride son satır dolu', () => {
    expect(tileSpans(13)).toEqual([3, 3, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
    expect(tileSpans(8)).toEqual([3, 3, 1, 1, 1, 1, 1, 1]);
  });

  it('kaç kategori olursa olsun satırlar dolar', () => {
    for (let count = 1; count <= 40; count += 1) {
      const spans = tileSpans(count);
      expect(spans, String(count)).toHaveLength(count);
      expect(sum(spans) % 6, String(count)).toBe(0);
      // Telefonda iki sütun: tek karolar çift sayıda, diğerleri tam satır.
      expect(spans.filter((span) => span === 1).length % 2, String(count)).toBe(0);
    }
  });

  it('kategori yoksa karo da yok', () => {
    expect(tileSpans(0)).toEqual([]);
    expect(tileSpans(1)).toEqual([6]);
  });
});
