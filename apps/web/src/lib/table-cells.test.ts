import { describe, expect, it } from 'vitest';
import { cellText } from './table-cells';

const km = { key: 'km', name: 'KM', unit: 'km', better: 'lower' as const };
const brand = { key: 'brand', name: 'Marka', unit: null, better: null };

describe('cellText', () => {
  it('sayı yerel biçimde ve birimle; metin olduğu gibi', () => {
    expect(cellText(120_000, km, 'tr')).toBe('120.000 km');
    expect(cellText(120_000, km, 'bg')).toBe('120\u00a0000 km');
    expect(cellText(2015, { ...km, unit: null }, 'tr')).toBe('2015');
    expect(cellText('Renault', brand, 'tr')).toBe('Renault');
  });

  it('eksik veya boş değer null (tabloda "–")', () => {
    expect(cellText(undefined, km, 'tr')).toBeNull();
    expect(cellText('', brand, 'tr')).toBeNull();
  });
});
