import { describe, expect, it } from 'vitest';
import type { SearchState } from './search-url';
import { cellText, splitColumns, visibleColumns } from './table-cells';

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

describe('splitColumns', () => {
  const columns = (...keys: string[]) =>
    keys.map((key) => ({ key, name: key, unit: null, better: null }));
  const keysOf = (split: ReturnType<typeof splitColumns>) => ({
    inTitle: split.inTitle.map((c) => c.key),
    cells: split.cells.map((c) => c.key),
  });

  it('marka, seri ve model başlığın altında; kalanlar kendi sütununda', () => {
    expect(
      keysOf(splitColumns(columns('brand', 'series', 'model', 'year', 'km', 'color'))),
    ).toEqual({ inTitle: ['brand', 'series', 'model'], cells: ['year', 'km', 'color'] });
  });

  it('beşten sonrası da başlığın altına iner: fiyat ve yer tabloda kalır', () => {
    expect(keysOf(splitColumns(columns('a', 'b', 'c', 'd', 'e', 'f', 'g')))).toEqual({
      inTitle: ['f', 'g'],
      cells: ['a', 'b', 'c', 'd', 'e'],
    });
  });
});

describe('visibleColumns', () => {
  const columns = ['brand', 'series', 'year'].map((key) => ({
    key,
    name: key,
    unit: null,
    better: null,
  }));

  it('tek değeri seçili sütun düşer: her satırda aynı değer yazmaz', () => {
    const keys = (attributes: SearchState['attributes']) =>
      visibleColumns(columns, attributes).map((c) => c.key);
    expect(keys({})).toEqual(['brand', 'series', 'year']);
    expect(keys({ brand: { values: ['bmw'] } })).toEqual(['series', 'year']);
    expect(keys({ brand: { values: ['bmw', 'renault'] }, year: { min: 2018 } })).toEqual([
      'brand',
      'series',
      'year',
    ]);
  });
});
