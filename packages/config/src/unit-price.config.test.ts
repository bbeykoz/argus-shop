import { describe, expect, it } from 'vitest';
import { unitPriceMinor } from './unit-price.config.js';

describe('metrekare fiyatı', () => {
  it('satılıkta fiyat bölü alan; yüksek tutarda kuruşsuz', () => {
    expect(unitPriceMinor('realEstate.housing.sale', 750_000_000, 130)).toBe(5_769_200);
    expect(unitPriceMinor('realEstate.land.sale', 1_250_000, 1_800)).toBe(694);
  });

  it('kiralıkta, alanı ya da fiyatı olmayan ilanda ve başka kategoride yok', () => {
    expect(unitPriceMinor('realEstate.housing.rent', 2_500_000, 90)).toBeNull();
    expect(unitPriceMinor('realEstate.land.flatForLand', 2_500_000, 90)).toBeNull();
    expect(unitPriceMinor('realEstate.housing.sale', 2_500_000, undefined)).toBeNull();
    expect(unitPriceMinor('realEstate.housing.sale', 2_500_000, 0)).toBeNull();
    expect(unitPriceMinor('realEstate.housing.sale', null, 90)).toBeNull();
    expect(unitPriceMinor('realEstate.housing.sale', 0, 90)).toBeNull();
    expect(unitPriceMinor('vehicles.cars', 2_500_000, 90)).toBeNull();
  });
});
