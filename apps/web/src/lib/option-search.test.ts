import { describe, expect, it } from 'vitest';
import { matchesOption } from './option-search';

const vw = { value: 'volkswagen', label: 'Volkswagen' };
const land = { value: 'land-rover', label: 'Land Rover' };
const citroen = { value: 'citroen', label: 'Citroën' };

describe('matchesOption', () => {
  it('kelime başından eşleşir; büyük harf, aksan ve boşluk önemsiz', () => {
    expect(matchesOption(vw, ' VOLKS')).toBe(true);
    expect(matchesOption(land, 'rover')).toBe(true);
    expect(matchesOption(land, 'over')).toBe(false);
    expect(matchesOption(citroen, 'citroe')).toBe(true);
    expect(matchesOption(vw, '')).toBe(true);
  });

  it('Bulgarcadaki söylenişle yazılan marka', () => {
    const named = (value: string, label: string, query: string) =>
      matchesOption({ value, label }, query);
    expect(named('bmw', 'BMW', 'бмв')).toBe(true);
    expect(named('mercedes-benz', 'Mercedes-Benz', 'Мерцедес')).toBe(true);
    expect(named('renault', 'Renault', 'рено')).toBe(true);
    expect(named('hyundai', 'Hyundai', 'хюндай')).toBe(true);
    // Harf harf aynı olan marka takma ad istemez.
    expect(named('opel', 'Opel', 'опел')).toBe(true);
  });

  it('kısaltma, alt marka ve Kiril yazım', () => {
    expect(matchesOption(vw, 'vw')).toBe(true);
    expect(matchesOption(land, 'range')).toBe(true);
    expect(matchesOption({ value: 'lada', label: 'Lada' }, 'лада')).toBe(true);
    expect(matchesOption({ value: 'lada', label: 'Lada' }, 'ВАЗ')).toBe(true);
    expect(matchesOption(vw, 'range')).toBe(false);
  });
});
