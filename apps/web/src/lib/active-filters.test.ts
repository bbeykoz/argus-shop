import { describe, expect, it } from 'vitest';
import { activeFilters, withAttribute } from './active-filters';
import type { FilterAttribute, SearchState } from './search-url';

const CARS: readonly FilterAttribute[] = [
  { key: 'brand', type: 'SELECT', name: 'Marka', dependsOn: null },
  { key: 'series', type: 'SELECT', name: 'Seri', dependsOn: 'brand' },
  { key: 'model', type: 'SELECT', name: 'Model', dependsOn: 'series' },
  { key: 'km', type: 'NUMBER', name: 'Kilometre', dependsOn: null },
];
const state: SearchState = {
  categoryId: 'c',
  q: 'temiz',
  priceMax: 5000,
  noPaint: true,
  business: false,
  sort: 'priceAsc',
  page: 3,
  attributes: {
    brand: { values: ['bmw'] },
    series: { values: ['bmw-3-series'] },
    model: { values: ['bmw-3-series-320i', 'bmw-3-series-318i'] },
    km: { min: 10, max: 20 },
  },
};

describe('withAttribute', () => {
  it('alan boşalınca altındakiler ve sayfa da düşer', () => {
    expect(withAttribute(state, CARS, 'series', {})).toEqual({
      ...state,
      page: undefined,
      attributes: { brand: { values: ['bmw'] }, km: { min: 10, max: 20 } },
    });
  });

  it('değer değişince altındaki eski seçimler düşer, diğer süzgeçler kalır', () => {
    expect(withAttribute(state, CARS, 'brand', { values: ['renault'] }).attributes).toEqual({
      brand: { values: ['renault'] },
      km: { min: 10, max: 20 },
    });
    expect(withAttribute(state, CARS, 'km', { max: 5 }).attributes).toEqual({
      ...state.attributes,
      km: { max: 5 },
    });
  });
});

describe('döngülü bağımlılık', () => {
  it('sonsuza girmez', () => {
    const loop = CARS.map((a) => (a.key === 'brand' ? { ...a, dependsOn: 'model' } : a));
    expect(withAttribute(state, loop, 'brand', { values: ['fiat'] }).attributes).toEqual({
      brand: { values: ['fiat'] },
      km: { min: 10, max: 20 },
    });
  });
});

describe('activeFilters', () => {
  it('her süzgeç tek tek kaldırılır; sıralama ve sayfa süzgeç değildir', () => {
    const filters = activeFilters(state, CARS);
    expect(filters.map((f) => f.id)).toEqual([
      'q',
      'brand:bmw',
      'series:bmw-3-series',
      'model:bmw-3-series-320i',
      'model:bmw-3-series-318i',
      'km',
      'price',
      'business',
      'noPaint',
    ]);
    const next = (id: string) => filters.find((f) => f.id === id)!.next;
    expect(next('q')).toEqual({ ...state, q: undefined, page: undefined });
    expect(next('price').priceMax).toBeUndefined();
    expect(next('price').attributes).toEqual(state.attributes);
    expect(next('model:bmw-3-series-320i').attributes.model).toEqual({
      values: ['bmw-3-series-318i'],
    });
    expect(next('brand:bmw').attributes).toEqual({ km: { min: 10, max: 20 } });
    expect(next('noPaint')).not.toHaveProperty('noPaint');
  });

  it('aranan fotoğraf da çip olarak kaldırılır', () => {
    const [chip] = activeFilters({ like: 'f', attributes: {} }, CARS);
    expect(chip).toMatchObject({ id: 'like', kind: 'flag' });
    expect(chip!.next).toEqual({ attributes: {} });
  });

  it('süzgeç yoksa boş', () => {
    expect(activeFilters({ categoryId: 'c', page: 2, attributes: {} }, CARS)).toEqual([]);
  });
});
