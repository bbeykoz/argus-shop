import { describe, expect, it } from 'vitest';
import { nextInChain, pickerItems } from './chain-picker';
import type { SearchResult } from './listing-api';
import type { FilterAttribute } from './search-url';

const CHAIN: readonly FilterAttribute[] = [
  { key: 'brand', type: 'SELECT', name: 'Marka', dependsOn: null },
  { key: 'series', type: 'SELECT', name: 'Seri', dependsOn: 'brand' },
  { key: 'model', type: 'SELECT', name: 'Model', dependsOn: 'series' },
];
const next = (attributes: Record<string, string[]>) =>
  nextInChain(CHAIN, {
    attributes: Object.fromEntries(
      Object.entries(attributes).map(([k, values]) => [k, { values }]),
    ),
  })?.key ?? null;

describe('nextInChain', () => {
  it('sırayla marka, seri, model; hepsi seçiliyse ya da birden çok markada adım yok', () => {
    expect(next({})).toBe('brand');
    expect(next({ brand: ['bmw'] })).toBe('series');
    expect(next({ brand: ['bmw'], series: ['bmw-3-series'] })).toBe('model');
    expect(next({ brand: ['bmw'], series: ['s'], model: ['m'] })).toBeNull();
    expect(next({ brand: ['bmw', 'renault'] })).toBeNull();
    expect(nextInChain([], { attributes: {} })).toBeNull();
  });
});

describe('pickerItems', () => {
  const facets = {
    categories: [],
    price: { min: null, max: null },
    attributes: [
      {
        key: 'brand',
        type: 'SELECT',
        name: 'Marka',
        unit: null,
        dependsOn: null,
        buckets: [
          { value: 'renault', label: 'Renault', count: 9 },
          { value: 'bmw', label: 'BMW', count: 2 },
        ],
      },
    ],
  } as SearchResult['facets'];
  const options = [
    { value: 'abarth', label: 'Abarth' },
    { value: 'bmw', label: 'BMW' },
    { value: 'renault', label: 'Renault' },
    { value: 'volvo', label: 'Volvo' },
  ];

  it('ilanı olanlar önce, kalanlar katalog sırasında', () => {
    const items = pickerItems(CHAIN[0]!, options, facets, (value) => `/x/${value}`);
    expect(items.map((i) => [i.value, i.count])).toEqual([
      ['renault', 9],
      ['bmw', 2],
      ['abarth', 0],
      ['volvo', 0],
    ]);
    expect(items[0]!.href).toBe('/x/renault');
  });

  it('katalog listesi yoksa sayımlar', () => {
    const items = pickerItems(CHAIN[0]!, null, facets, (value) => value);
    expect(items.map((i) => i.label)).toEqual(['Renault', 'BMW']);
  });
});
