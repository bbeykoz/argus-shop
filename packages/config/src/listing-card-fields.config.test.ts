import { describe, expect, it } from 'vitest';
import {
  CARD_FIELDS,
  cardFieldsForCategoryKey,
  cardSpecsForCategoryKey,
} from './listing-card-fields.config.js';

describe('ürün kartı alanları', () => {
  it('ikinci el ve moda kökleri; alt kategori kökün alanlarını alır', () => {
    expect(cardFieldsForCategoryKey('fashion.shoes')).toEqual(['brand', 'condition', 'size']);
    expect(cardFieldsForCategoryKey('secondHand')).toEqual(['brand', 'condition']);
    expect(cardFieldsForCategoryKey('vehicles.cars')).toEqual([]);
    expect(cardFieldsForCategoryKey('cosmetics.makeup')).toEqual(['brand']);
    expect(cardFieldsForCategoryKey('')).toEqual([]);
  });

  it('bilgi satırı: araçta yıl, km, yakıt; konutta oda ve alan', () => {
    const keys = (key: string) => cardSpecsForCategoryKey(key).map((field) => field.key);
    expect(keys('vehicles.cars')).toEqual(['year', 'km', 'fuel']);
    expect(keys('realEstate')).toEqual(['rooms', 'area']);
    expect(keys('machinery')).toEqual(['year', 'hours']);
    expect(keys('fashion.shoes')).toEqual([]);
  });

  it('yalnızca bilinen alanlar', () => {
    for (const fields of Object.values(CARD_FIELDS)) {
      for (const field of fields) expect(['brand', 'condition', 'size']).toContain(field);
    }
  });
});
