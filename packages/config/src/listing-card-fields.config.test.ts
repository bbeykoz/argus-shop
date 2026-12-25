import { describe, expect, it } from 'vitest';
import { CARD_FIELDS, cardFieldsForCategoryKey } from './listing-card-fields.config.js';

describe('ürün kartı alanları', () => {
  it('ikinci el ve moda kökleri; alt kategori kökün alanlarını alır', () => {
    expect(cardFieldsForCategoryKey('fashion.shoes')).toEqual(['brand', 'condition', 'size']);
    expect(cardFieldsForCategoryKey('secondHand')).toEqual(['brand', 'condition']);
    expect(cardFieldsForCategoryKey('vehicles.cars')).toEqual([]);
    expect(cardFieldsForCategoryKey('cosmetics.makeup')).toEqual(['brand']);
    expect(cardFieldsForCategoryKey('')).toEqual([]);
  });

  it('yalnızca bilinen alanlar', () => {
    for (const fields of Object.values(CARD_FIELDS)) {
      for (const field of fields) expect(['brand', 'condition', 'size']).toContain(field);
    }
  });
});
