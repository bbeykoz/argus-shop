import { describe, expect, it } from 'vitest';
import { BODY_PARTS, BODY_STATES, isBodyPartKey } from './body-parts.config.js';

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
});
