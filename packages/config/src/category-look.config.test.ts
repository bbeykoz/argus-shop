import { describe, expect, it } from 'vitest';
import { CATEGORY_LOOK_KEYS, categoryLook } from './category-look.config.js';
import { DEPARTMENTS } from './departments.config.js';
import { WORLDS } from './worlds.config.js';

/** Beyaz yazının bu zeminde WCAG kontrastı. */
function whiteOn(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const c = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 1.05 / (0.2126 * r! + 0.7152 * g! + 0.0722 * b! + 0.05);
}

describe('categoryLook', () => {
  it('her dünyanın kök kategorisinin kendi görünüşü vardır', () => {
    for (const key of WORLDS.flatMap((world) => world.rootKeys)) {
      expect(CATEGORY_LOOK_KEYS, key).toContain(key);
    }
  });

  it('görünüşü olmayan alt kategori en yakın üstünkini alır', () => {
    expect(categoryLook('fashion.shoes.women.boots')).toEqual(categoryLook('fashion.shoes'));
    expect(categoryLook('jobs.something')).toEqual(categoryLook('jobs'));
  });

  it('bilinmeyen anahtar boş kalmaz', () => {
    expect(categoryLook('unknown.key').icon).toBe('grid');
    expect(categoryLook('').icon).toBe('grid');
  });

  it('panelden eklenen kategori kendi simgesini, tanımlı kategori buradakini kullanır', () => {
    expect(categoryLook('newRoot', 'gift')).toEqual({ ...categoryLook('newRoot'), icon: 'gift' });
    expect(categoryLook('fashion.capsule', 'gift').tint).toBe(categoryLook('fashion').tint);
    expect(categoryLook('fashion', 'gift')).toEqual(categoryLook('fashion'));
    expect(categoryLook('newRoot', null).icon).toBe('grid');
  });

  it('beyaz yazı her renkte okunur (4,5:1)', () => {
    const tints = [
      ...CATEGORY_LOOK_KEYS.map((key) => categoryLook(key).tint),
      ...DEPARTMENTS.map((department) => department.tint),
    ];
    for (const tint of new Set(tints)) {
      expect(tint).toMatch(/^#[0-9a-f]{6}$/);
      expect(whiteOn(tint), tint).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('aynı üst kategorinin komşu çocukları aynı renkte değildir', () => {
    const parentOf = (key: string) => key.slice(0, Math.max(0, key.lastIndexOf('.')));
    for (const parent of new Set(CATEGORY_LOOK_KEYS.map(parentOf))) {
      if (!parent) continue;
      const tints = CATEGORY_LOOK_KEYS.filter((key) => parentOf(key) === parent).map(
        (key) => categoryLook(key).tint,
      );
      tints.slice(1).forEach((tint, i) => expect(tint, `${parent} ${i}`).not.toBe(tints[i]));
    }
  });
});
