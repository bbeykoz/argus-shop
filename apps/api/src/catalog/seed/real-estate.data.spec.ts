import { describe, expect, it } from 'vitest';
import { CATALOG, type SeedAttribute, type SeedCategory } from './catalog.data.js';

const root = CATALOG.find((category) => category.key === 'realEstate')!;
const kind = (name: string) => root.children!.find((c) => c.key === `realEstate.${name}`)!;
const attribute = (category: SeedCategory, key: string): SeedAttribute | undefined =>
  category.attributes?.find((a) => a.key === key);
const values = (category: SeedCategory, key: string) =>
  attribute(category, key)?.options?.map((o) => o.value) ?? [];

describe('emlak kataloğu (giydirme b4)', () => {
  it('yedi tür, referans sırasıyla', () => {
    expect(root.children!.map((c) => c.key.split('.')[1])).toEqual([
      'housing',
      'commercial',
      'land',
      'projects',
      'building',
      'timeshare',
      'tourism',
    ]);
    expect(kind('building').name).toEqual({ tr: 'Bina', bg: 'Сгради', en: 'Buildings' });
    expect(kind('timeshare').name.tr).toBe('Devremülk');
    expect(kind('tourism').name.tr).toBe('Turistik Tesis');
  });

  it('her türün satılık ve kiralığı iki markette; proje yalnızca satılıktır, bölünmez', () => {
    for (const category of root.children!) {
      const children = category.children ?? [];
      if (category.key === 'realEstate.projects') {
        expect(children).toEqual([]);
        continue;
      }
      expect(children.slice(0, 2).map((c) => c.key)).toEqual([
        `${category.key}.sale`,
        `${category.key}.rent`,
      ]);
      expect(children[0]!.name).toEqual({ tr: 'Satılık', bg: 'Продажби', en: 'For sale' });
      expect(children[1]!.name).toEqual({ tr: 'Kiralık', bg: 'Наеми', en: 'For rent' });
      for (const node of [category, ...children]) expect(node.markets, node.key).toBeUndefined();
    }
    expect(kind('land').children!.at(-1)).toMatchObject({
      key: 'realEstate.land.flatForLand',
      name: { tr: 'Kat Karşılığı' },
    });
  });

  it('bina kat sayısı ister (1–200)', () => {
    expect(attribute(kind('building'), 'floorCount')).toMatchObject({
      type: 'NUMBER',
      required: true,
      filterable: true,
      min: 1,
      max: 200,
    });
  });

  it('konut, iş yeri ve turistik tesisin türü zorunlu ve süzülebilir', () => {
    for (const name of ['housing', 'commercial', 'tourism']) {
      expect(attribute(kind(name), 'propertyType'), name).toMatchObject({
        type: 'SELECT',
        required: true,
        filterable: true,
      });
      expect(values(kind(name), 'propertyType').at(-1), name).toBe('other');
    }
    expect(values(kind('housing'), 'propertyType')).toEqual(
      expect.arrayContaining(['apartment', 'residence', 'house', 'villa', 'summerhouse']),
    );
    expect(values(kind('commercial'), 'propertyType')).toEqual(
      expect.arrayContaining(['shop', 'office', 'warehouse', 'factory']),
    );
  });

  it('arsada eski imar değerleri durur', () => {
    expect(values(kind('land'), 'zoning')).toEqual(
      expect.arrayContaining(['residential', 'commercial', 'agricultural']),
    );
  });

  it('konutun eski alanları ve değerleri yerinde', () => {
    for (const key of ['rooms', 'buildingAge', 'floor', 'heating', 'duesMonthly', 'act16']) {
      expect(attribute(kind('housing'), key), key).toBeDefined();
    }
    expect(values(kind('housing'), 'rooms')).toEqual(
      expect.arrayContaining(['1-0', '1-1', '2-1', '3-1', '4-1', '5-plus']),
    );
  });
});
