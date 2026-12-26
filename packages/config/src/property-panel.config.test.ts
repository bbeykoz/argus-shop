import { describe, expect, it } from 'vitest';
import { isPropertyTabId, PROPERTY_TABS } from './property-panel.config.js';
import { toolbarForCategoryKey } from './search-toolbar.config.js';

describe('emlak arama paneli', () => {
  it('altı sekme, referans sırasıyla; her biri kendi kategorisinde', () => {
    expect(PROPERTY_TABS.map((tab) => tab.id)).toEqual([
      'housing',
      'commercial',
      'land',
      'building',
      'timeshare',
      'tourism',
    ]);
    for (const tab of PROPERTY_TABS) expect(tab.categoryKey).toBe(`realEstate.${tab.id}`);
  });

  it('alanlar sekme içinde tekil: aynı alan iki kez sorulmaz', () => {
    for (const { id, fields, more } of PROPERTY_TABS) {
      const all = [...fields, ...more];
      expect(new Set(all).size, id).toBe(all.length);
      expect(fields.length, id).toBeGreaterThan(0);
    }
  });

  it('adresteki sekme adı doğrulanır', () => {
    expect(isPropertyTabId('land')).toBe(true);
    expect(isPropertyTabId('projects')).toBe(false);
    expect(isPropertyTabId(undefined)).toBe(false);
  });

  it('emlakın araç çubuğu: fiyat, m², oda; kurumsal satıcı emlak ofisidir', () => {
    const toolbar = toolbarForCategoryKey('realEstate.housing.sale')!;
    expect(toolbar.businessSeller).toBe('agency');
    expect(toolbar.fields.map((f) => f.key).slice(0, 3)).toEqual(['price', 'area', 'rooms']);
  });
});
