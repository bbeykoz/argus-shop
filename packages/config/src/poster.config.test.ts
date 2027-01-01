import { describe, expect, it } from 'vitest';
import { posterKind, posterPath } from './poster.config.js';

describe('ilan afişi', () => {
  it('araç ve evde satılık ya da kiralık, diğer kategoride yok', () => {
    expect(posterKind('vehicles.cars')).toBe('sale');
    expect(posterKind('vehicles.rental')).toBe('rent');
    expect(posterKind('realEstate.housing.rent')).toBe('rent');
    expect(posterKind('realEstate.housing.sale')).toBe('sale');
    expect(posterKind('realEstate')).toBe('sale');
    expect(posterKind('secondHand.phones')).toBeNull();
    expect(posterKind('')).toBeNull();
  });

  it('kısa adres', () => {
    expect(posterPath(10_000_042)).toBe('/i/10000042');
  });
});
