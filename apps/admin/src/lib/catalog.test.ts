import { describe, expect, it } from 'vitest';
import {
  ancestors,
  attributeBody,
  buildTree,
  categoryBody,
  flattenTree,
  formValues,
  hasOptions,
  isUuid,
  localized,
  nameIn,
  numberField,
  optionBody,
  subtreeIds,
  type AdminCategory,
} from './catalog';

const category = (id: string, parentId: string | null, extra: Partial<AdminCategory> = {}) =>
  ({
    id,
    key: id,
    parentId,
    depth: parentId ? 1 : 0,
    listingType: 'PHYSICAL',
    icon: null,
    sortOrder: 0,
    enabled: true,
    names: { tr: id.toUpperCase() },
    slugs: {},
    attributeCount: 0,
    imageUrl: null,
    ...extra,
  }) satisfies AdminCategory;

const form = (entries: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.append(key, value);
  return data;
};

describe('kategori ağacı', () => {
  const list = [
    category('b', null, { sortOrder: 2 }),
    category('a', null, { sortOrder: 1 }),
    category('c', 'a', { names: { tr: 'Zeta' } }),
    category('d', 'a', { names: { en: 'Alpha' } }),
    category('e', 'c'),
    category('orphan', 'archived'),
  ];

  it('kardeşler sıra numarası ve ada göre; üstü arşivlenmiş kayıt gizli', () => {
    const tree = buildTree(list, 'tr');
    expect(tree.map((n) => n.id)).toEqual(['a', 'b']);
    expect(tree[0]?.children.map((n) => n.id)).toEqual(['d', 'c']);
    expect(flattenTree(tree, 'tr').map((c) => c.id)).toEqual(['a', 'd', 'c', 'e', 'b']);
  });

  it('üstler, alt ağaç ve ad yedeği', () => {
    expect(ancestors(list, 'e').map((c) => c.id)).toEqual(['a', 'c', 'e']);
    expect([...subtreeIds(list, 'a')].sort()).toEqual(['a', 'c', 'd', 'e']);
    expect(nameIn({ en: 'Alpha' }, 'tr')).toBe('Alpha');
    expect(nameIn({}, 'tr', 'key')).toBe('key');
  });
});

describe('form gövdeleri', () => {
  it('çok dilli alanlar boşları atlar; sayılar virgül kabul eder', () => {
    expect(localized(form({ 'names.tr': ' Drone ', 'names.bg': '' }), 'names')).toEqual({
      tr: 'Drone',
    });
    expect(numberField(form({ n: '1 250,5' }), 'n')).toBe(1250.5);
    expect(numberField(form({ n: '' }), 'n')).toBeNull();
    expect(numberField(form({ n: 'abc' }), 'n')).toBe('abc');
  });

  it('kategori: oluştururken anahtar, güncellerken boş simge null', () => {
    const data = form({
      key: 'hobby.drones',
      parentId: '',
      listingType: '',
      sortOrder: '3',
      enabled: 'on',
      'names.tr': 'Drone',
      'slugs.bg': 'droni',
    });
    expect(categoryBody(data, 'create')).toEqual({
      key: 'hobby.drones',
      parentId: null,
      sortOrder: 3,
      enabled: true,
      names: { tr: 'Drone' },
      slugs: { bg: 'droni' },
    });
    expect(categoryBody(form({ listingType: 'VEHICLE', icon: '' }), 'update')).toEqual({
      parentId: null,
      listingType: 'VEHICLE',
      icon: null,
      enabled: false,
      names: {},
    });
    expect(categoryBody(form({ icon: 'plane' }), 'create')).toMatchObject({ icon: 'plane' });
  });

  it('alan ve seçenek', () => {
    expect(
      attributeBody(
        form({
          key: 'flightTime',
          type: 'NUMBER',
          required: 'on',
          min: '1',
          max: '',
          'units.tr': 'dk',
          'hints.en': 'Minutes',
        }),
        'create',
      ),
    ).toEqual({
      key: 'flightTime',
      type: 'NUMBER',
      required: true,
      filterable: false,
      dependsOn: null,
      min: 1,
      max: null,
      maxLength: null,
      names: {},
      units: { tr: 'dk' },
      hints: { en: 'Minutes' },
    });
    expect(attributeBody(form({ dependsOn: 'brand', sortOrder: '2' }), 'update')).toMatchObject({
      dependsOn: 'brand',
      sortOrder: 2,
    });
    expect(
      optionBody(form({ value: 'dji', parentValue: 'x', 'labels.tr': 'DJI' }), 'create'),
    ).toEqual({
      value: 'dji',
      parentValue: 'x',
      labels: { tr: 'DJI' },
    });
    expect(optionBody(form({ value: 'dji', sortOrder: '4' }), 'update')).toEqual({
      labels: {},
      sortOrder: 4,
    });
    // Tanıtım yalnızca oyun formunda; silinen metin boş gönderilir ki kalksın.
    expect(
      optionBody(
        form({ 'descriptions.tr': ' Nişancı ', 'descriptions.bg': '', 'descriptions.en': '' }),
        'update',
      ),
    ).toEqual({ labels: {}, descriptions: { tr: 'Nişancı', bg: '', en: '' } });
  });

  it('yardımcılar', () => {
    expect(formValues(form({ a: '1', $ACTION_ID_x: 'y' }))).toEqual({ a: '1' });
    expect(hasOptions('MULTISELECT')).toBe(true);
    expect(hasOptions('TEXT')).toBe(false);
    expect(isUuid('0193a5b2-7c1e-7f00-8a00-000000000001')).toBe(true);
    expect(isUuid('x')).toBe(false);
  });
});
