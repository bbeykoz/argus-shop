import { describe, expect, it } from 'vitest';
import { presetRange, SEARCH_TOOLBARS, toolbarForCategoryKey } from './search-toolbar.config.js';

describe('arama araç çubuğu', () => {
  it('kök kategorinin çubuğu; tanımsız kökte yok', () => {
    expect(
      toolbarForCategoryKey('vehicles.cars')
        ?.fields.map((f) => f.key)
        .slice(0, 5),
    ).toEqual(['year', 'km', 'powerHp', 'engineCc', 'price']);
    expect(toolbarForCategoryKey('fashion.women')).toBeNull();
    expect(toolbarForCategoryKey('')).toBeNull();
  });

  it('hazır aralıklar geçerli ve alanlar tekil', () => {
    for (const { fields } of Object.values(SEARCH_TOOLBARS)) {
      expect(new Set(fields.map((f) => f.key)).size).toBe(fields.length);
      for (const preset of fields.flatMap((f) => f.presets ?? [])) {
        const { min, max } = presetRange(preset, 2026);
        expect(min !== undefined || max !== undefined).toBe(true);
        if (min !== undefined && max !== undefined) expect(min).toBeLessThan(max);
      }
    }
  });

  it('"son N yıl" bulunulan yıldan hesaplanır', () => {
    expect(presetRange({ lastYears: 5 }, 2026)).toEqual({ min: 2021 });
    expect(presetRange({ min: 150 }, 2026)).toEqual({ min: 150 });
  });
});
