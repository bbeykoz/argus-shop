import { describe, expect, it } from 'vitest';
import { bodyStates, nextBodyState } from './body-parts';

describe('boya/değişen şeması', () => {
  it('tıklama durumu sırayla değiştirir, sonra boşa döner', () => {
    expect(nextBodyState('')).toBe('original');
    expect(nextBodyState('original')).toBe('localPaint');
    expect(nextBodyState('localPaint')).toBe('painted');
    expect(nextBodyState('painted')).toBe('replaced');
    expect(nextBodyState('replaced')).toBe('');
    expect(nextBodyState('bozuk')).toBe('original');
  });

  it('alan değerlerinden parça durumları; tanınmayan değer yok sayılır', () => {
    expect(bodyStates({ bodyHood: 'painted', bodyRoof: 'x', brand: 'bmw' })).toEqual({
      hood: 'painted',
    });
    expect(bodyStates({})).toEqual({});
  });
});
