import { describe, expect, it } from 'vitest';
import { categoryLanding } from './category-landing.config.js';
import { PROPERTY_TABS } from './property-panel.config.js';

describe('kök kategori sayfası', () => {
  it('yalnızca kök kategoride vitrinli giriş var', () => {
    expect(categoryLanding('vehicles')?.finder?.categories[0]).toBe('vehicles.cars');
    expect(categoryLanding('vehicles.cars')).toBeNull();
    expect(categoryLanding('fashion')).toBeNull();
  });

  it('emlakta araç seçici yerine arama paneli var', () => {
    const landing = categoryLanding('realEstate')!;
    expect(landing.finder).toBeUndefined();
    expect(landing.panel?.map((tab) => tab.categoryKey)).toEqual(
      PROPERTY_TABS.map((tab) => tab.categoryKey),
    );
  });

  it('seçicinin kategorileri kökün altında, ilgili kategoriler başka kökte', () => {
    const { finder, related } = categoryLanding('vehicles')!;
    expect(finder!.categories.every((key) => key.startsWith('vehicles.'))).toBe(true);
    expect(related.some((key) => key.startsWith('vehicles'))).toBe(false);
  });
});
