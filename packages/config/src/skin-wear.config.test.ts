import { describe, expect, it } from 'vitest';
import { SKIN_EXTERIORS, skinExterior, wearFits } from './skin-wear.config.js';

describe('skin aşınması', () => {
  it('sınıflar 0 ile 1 arasını boşluksuz kaplar', () => {
    expect(SKIN_EXTERIORS[0]!.min).toBe(0);
    expect(SKIN_EXTERIORS.at(-1)!.max).toBe(1);
    for (const [i, { max }] of SKIN_EXTERIORS.slice(0, -1).entries()) {
      expect(SKIN_EXTERIORS[i + 1]!.min).toBe(max);
    }
  });

  it('değer seçilen sınıfa uymalı; sınırdaki değer ikisine de uyar', () => {
    expect(wearFits('cs2-ft', 0.1534)).toBe(true);
    expect(wearFits('cs2-fn', 0.1534)).toBe(false);
    expect(wearFits('cs2-fn', 0.07)).toBe(true);
    expect(wearFits('cs2-mw', 0.07)).toBe(true);
    expect(wearFits(undefined, 0.5)).toBe(false);
  });

  it('kısaltma', () => {
    expect(skinExterior('cs2-bs')?.code).toBe('BS');
    expect(skinExterior('x')).toBeNull();
  });
});
