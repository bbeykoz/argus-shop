import { describe, expect, it } from 'vitest';
import { BODY_PARTS, BODY_STATES, hasBodyParts, isBodyPartKey } from './body-parts.config.js';

describe('boya/değişen parçaları', () => {
  it('13 parça, tekil anahtar ve şema yeri', () => {
    expect(BODY_PARTS).toHaveLength(13);
    expect(new Set(BODY_PARTS.map((p) => p.key)).size).toBe(13);
    expect(new Set(BODY_PARTS.map((p) => p.part)).size).toBe(13);
    expect(BODY_STATES).toEqual(['original', 'localPaint', 'painted', 'replaced']);
  });

  it('parça alanı tanınır', () => {
    expect(isBodyPartKey('bodyHood')).toBe(true);
    expect(isBodyPartKey('brand')).toBe(false);
  });

  it('parça şeması otomobil gövdeli kategorilerde ve altlarında', () => {
    expect(hasBodyParts('vehicles.cars')).toBe(true);
    expect(hasBodyParts('vehicles.cars.classic')).toBe(true);
    expect(hasBodyParts('vehicles.suv')).toBe(true);
    expect(hasBodyParts('vehicles.motorcycles')).toBe(false);
    expect(hasBodyParts('vehicles')).toBe(false);
    expect(hasBodyParts('vehicles.carsx')).toBe(false);
  });
});
