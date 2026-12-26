import { describe, expect, it } from 'vitest';
import { inRange, thumbs, valueAt } from './range-slider';

const EDGES = [0, 10, 20, 30, 500];

describe('aralık tutamaçları', () => {
  it('değer en yakın kenara oturur; boş uç en dışta', () => {
    expect(thumbs(EDGES, {})).toEqual([0, 4]);
    expect(thumbs(EDGES, { min: 12, max: 29 })).toEqual([1, 3]);
    expect(thumbs(EDGES, { min: 900 })).toEqual([4, 4]);
  });

  it('en dıştaki tutamaç süzgeci kaldırır; tutamaçlar birbirini geçmez', () => {
    expect(valueAt(EDGES, 'min', 0, {})).toEqual({});
    expect(valueAt(EDGES, 'min', 2, { max: 30 })).toEqual({ min: 20, max: 30 });
    expect(valueAt(EDGES, 'max', 4, { min: 10, max: 20 })).toEqual({ min: 10 });
    expect(valueAt(EDGES, 'max', 1, { min: 20 })).toEqual({ min: 10, max: 10 });
    expect(valueAt(EDGES, 'min', 3, { max: 20 })).toEqual({ min: 30, max: 30 });
  });

  it('çubuk, seçili aralıkla kesişiyorsa vurgulanır', () => {
    const bucket = { from: 10, to: 20 };
    expect(inRange(bucket, {})).toBe(true);
    expect(inRange(bucket, { min: 20 })).toBe(false);
    expect(inRange(bucket, { max: 10 })).toBe(true);
    expect(inRange(bucket, { max: 9 })).toBe(false);
  });
});
