import { describe, expect, it } from 'vitest';
import { isStoreSlug } from './store.js';

describe('isStoreSlug', () => {
  it('küçük harf, rakam ve tek tire; 3–40 karakter', () => {
    expect(isStoreSlug('oto-yildiz')).toBe(true);
    expect(isStoreSlug('a1b')).toBe(true);
    expect(isStoreSlug('a'.repeat(40))).toBe(true);
    for (const bad of [
      'ab',
      'a'.repeat(41),
      '-oto',
      'oto-',
      'oto--yildiz',
      'Oto',
      'oto_y',
      'ötö',
      1,
    ]) {
      expect(isStoreSlug(bad)).toBe(false);
    }
  });
});
