import { BODY_PARTS, BODY_STATES } from '@argus/config';
import { describe, expect, it } from 'vitest';
import { CATALOG, type SeedCategory } from './catalog.data.js';

function find(categories: readonly SeedCategory[], key: string): SeedCategory | undefined {
  for (const category of categories) {
    if (category.key === key) return category;
    const child = find(category.children ?? [], key);
    if (child) return child;
  }
  return undefined;
}

describe('otomobil tohumu (giydirme b2)', () => {
  const cars = find(CATALOG, 'vehicles.cars')!;

  it('her boya/değişen parçası zorunsuz SELECT, seçenekleri parça durumları', () => {
    for (const { key } of BODY_PARTS) {
      const attribute = cars.attributes?.find((a) => a.key === key);
      expect(attribute, key).toBeDefined();
      expect(attribute!.type).toBe('SELECT');
      expect(attribute!.required ?? false).toBe(false);
      expect(attribute!.options?.map((o) => o.value)).toEqual([...BODY_STATES]);
    }
  });

  it('donanım çoklu seçim, en az 12 seçenek', () => {
    const equipment = cars.attributes?.find((a) => a.key === 'equipment');
    expect(equipment?.type).toBe('MULTISELECT');
    expect(equipment!.options!.length).toBeGreaterThanOrEqual(12);
  });
});
