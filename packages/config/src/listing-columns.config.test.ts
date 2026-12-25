import { describe, expect, it } from 'vitest';
import { columnsForCategoryKey, LISTING_COLUMNS } from './listing-columns.config.js';

/** Katalog tohumundaki kök alanlar (apps/api/src/catalog/seed/catalog.data.ts). */
const SEED_KEYS: Record<string, readonly string[]> = {
  vehicles: ['brand', 'series', 'model', 'year', 'km', 'color', 'fuel', 'gear', 'body'],
  realEstate: [
    'propertyType',
    'area',
    'rooms',
    'zoning',
    'season',
    'floorCount',
    'roomCount',
    'buildingAge',
    'floor',
    'heating',
  ],
  parts: ['condition'],
  machinery: ['year', 'hours'],
};

describe('liste sütunları', () => {
  it('alt kategori kökünün sütunlarını alır', () => {
    expect(columnsForCategoryKey('vehicles.cars').map((c) => c.key)).toEqual([
      'brand',
      'series',
      'model',
      'year',
      'km',
      'color',
    ]);
    expect(columnsForCategoryKey('realEstate')[1]).toEqual({ key: 'area', better: 'higher' });
  });

  it('tablo dünyası dışındaki kökte sütun yok', () => {
    expect(columnsForCategoryKey('secondHand.electronics.phones')).toEqual([]);
    expect(columnsForCategoryKey('')).toEqual([]);
  });

  it('her sütun katalogdaki bir alandır', () => {
    for (const [root, columns] of Object.entries(LISTING_COLUMNS)) {
      for (const column of columns) expect(SEED_KEYS[root]).toContain(column.key);
    }
  });
});
