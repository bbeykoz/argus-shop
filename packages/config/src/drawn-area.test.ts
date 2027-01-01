import { describe, expect, it } from 'vitest';
import {
  AREA_POINTS_MAX,
  AREA_TEXT_MAX,
  decodeArea,
  encodeArea,
  insideArea,
  placesInArea,
  simplifyArea,
} from './drawn-area.js';

const at = (lat: number, lng: number) => ({ lat, lng });
const SQUARE = [at(40, 28), at(42, 28), at(42, 30), at(40, 30)];

describe('haritada çizilen alan', () => {
  it('adres yazısı gidip gelince aynı alandır; adreste kodlanması gereken harf yok', () => {
    const text = encodeArea([at(41.01234, 29.0345), at(-40.9, 29.1), at(41, 30)]);
    expect(text).toBe('41.012_29.035_-40.9_29.1_41_30');
    expect(new URLSearchParams({ draw: text }).toString()).toBe(`draw=${text}`);
    expect(decodeArea(text)).toEqual([at(41.012, 29.035), at(-40.9, 29.1), at(41, 30)]);
  });

  it.each([
    undefined,
    '',
    '41_29_40_28',
    '41_29_40_28_42',
    '91_29_40_28_42_30',
    '41_181_40_28_42_30',
    '41_29_40_28_42_x',
    '41_29_40_28_42_1e2',
    Array.from({ length: AREA_POINTS_MAX + 1 }, () => '41_29').join('_'),
  ])('bozuk yazı alan değildir: %s', (text) => {
    expect(decodeArea(text)).toBeNull();
  });

  it('en uzun alan yazısı sınıra sığar', () => {
    const points = Array.from({ length: AREA_POINTS_MAX }, () => at(-89.123, -179.123));
    const text = encodeArea(points);
    expect(text.length).toBeLessThanOrEqual(AREA_TEXT_MAX);
    expect(decodeArea(text)).toHaveLength(AREA_POINTS_MAX);
  });

  it('içeride ve dışarıda; girintili alanın girintisi dışarıdır', () => {
    expect(insideArea(at(41, 29), SQUARE)).toBe(true);
    expect(insideArea(at(41, 31), SQUARE)).toBe(false);
    expect(insideArea(at(43, 29), SQUARE)).toBe(false);
    const notch = [at(40, 28), at(42, 28), at(40.5, 29), at(42, 30), at(40, 30)];
    expect(insideArea(at(41.5, 29), notch)).toBe(false);
    expect(insideArea(at(41, 28.3), notch)).toBe(true);
  });

  it('içeride yer yoksa en yakını; yer yoksa boş', () => {
    const near = { id: 'yakin', ...at(41, 30.5) };
    const far = { id: 'uzak', ...at(45, 29) };
    const inside = { id: 'ic', ...at(41, 29) };
    expect(placesInArea([far, near, inside], SQUARE)).toEqual([inside]);
    expect(placesInArea([far, near], SQUARE)).toEqual([near]);
    expect(placesInArea([], SQUARE)).toEqual([]);
  });

  it('elle çizilen daire biçimini koruyarak azalır', () => {
    const circle = Array.from({ length: 600 }, (_, i) => {
      const angle = (i / 600) * 2 * Math.PI;
      return at(100 + 80 * Math.sin(angle), 100 + 80 * Math.cos(angle));
    });
    const simple = simplifyArea(circle, 0.01);
    expect(simple.length).toBeLessThanOrEqual(AREA_POINTS_MAX);
    expect(simple.length).toBeGreaterThan(8);
    expect(insideArea(at(100, 170), simple)).toBe(true);
    expect(insideArea(at(100, 190), simple)).toBe(false);
  });
});
