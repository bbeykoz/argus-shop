import { describe, expect, it, vi } from 'vitest';
import type { SearchResult } from './listing-api';
import { optionLabels, optionTotal } from './option-labels';
import type { FilterAttribute } from './search-url';

const ATTRIBUTES: readonly FilterAttribute[] = [
  { key: 'brand', type: 'SELECT', name: 'Marka', dependsOn: null },
  { key: 'series', type: 'SELECT', name: 'Seri', dependsOn: 'brand' },
  { key: 'fuel', type: 'SELECT', name: 'Yakıt', dependsOn: null },
  { key: 'km', type: 'NUMBER', name: 'Kilometre', dependsOn: null },
];
const OPTIONS: Record<string, { value: string; label: string }[]> = {
  'brand:': [{ value: 'bmw', label: 'BMW' }],
  'series:bmw': [{ value: 'bmw-x3', label: 'X3' }],
  'series:fiat': [{ value: 'fiat-egea', label: 'Egea' }],
  'fuel:': [
    { value: 'electric', label: 'Elektrik' },
    { value: 'diesel', label: 'Dizel' },
  ],
};
const optionsOf = vi.fn(
  async (key: string, parent: string | null) => OPTIONS[`${key}:${parent ?? ''}`] ?? null,
);
const facets = {
  categories: [],
  price: { min: null, max: null },
  attributes: [
    {
      key: 'fuel',
      type: 'SELECT',
      name: 'Yakıt',
      unit: null,
      dependsOn: null,
      buckets: [{ value: 'diesel', label: 'Dizel', count: 3 }],
    },
  ],
} as unknown as SearchResult['facets'];

describe('optionLabels', () => {
  it('sonuçta ilanı olmayan seçim de adıyla yazılır; bağımlı alan üstünün listesinden', async () => {
    const labels = await optionLabels({
      attributes: ATTRIBUTES,
      filters: {
        brand: { values: ['bmw', 'fiat'] },
        series: { values: ['bmw-x3', 'fiat-egea'] },
        fuel: { values: ['electric', 'diesel'] },
        km: { max: 5 },
      },
      facets,
      optionsOf,
    });
    expect(Object.fromEntries(labels)).toEqual({
      'brand:bmw': 'BMW',
      'series:bmw-x3': 'X3',
      'series:fiat-egea': 'Egea',
      'fuel:diesel': 'Dizel',
      'fuel:electric': 'Elektrik',
    });
  });

  it('adı sonuçta olan seçim için liste istenmez', async () => {
    optionsOf.mockClear();
    await optionLabels({
      attributes: ATTRIBUTES,
      filters: { fuel: { values: ['diesel'] } },
      facets,
      optionsOf,
    });
    expect(optionsOf).not.toHaveBeenCalled();
  });
});

describe('optionTotal', () => {
  const options = [
    { value: 'suv', count: 40 },
    { value: 'sedan', count: 20 },
  ];
  it('seçim varsa toplamları; yoksa bu bilgiyi yazmayanları da sayan genel toplam', () => {
    const all = { value: 100, exact: true };
    expect(optionTotal(options, new Set(['suv']), all)).toEqual({ value: 40, exact: true });
    expect(optionTotal(options, new Set(), all)).toEqual(all);
    // Süzgeç açıkken genel toplam bilinmez.
    expect(optionTotal(options, new Set(), null)).toBeNull();
  });
});
