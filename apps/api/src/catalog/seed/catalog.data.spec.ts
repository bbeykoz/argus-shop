import { BODY_PARTS, BODY_STATES } from '@argus/config';
import { describe, expect, it } from 'vitest';
import { CATALOG, type SeedCategory } from './catalog.data.js';

function find(categories: readonly SeedCategory[], key: string): SeedCategory | undefined {
  for (const category of categories) {
    if (category.key === key) return category;
    const child = find(category.children ?? [], key);
    if (child) return child;
  }
  return undefined;
}

describe('otomobil tohumu (giydirme b2)', () => {
  const cars = find(CATALOG, 'vehicles.cars')!;

  it('her boya/değişen parçası zorunsuz SELECT, seçenekleri parça durumları', () => {
    for (const { key } of BODY_PARTS) {
      const attribute = cars.attributes?.find((a) => a.key === key);
      expect(attribute, key).toBeDefined();
      expect(attribute!.type).toBe('SELECT');
      expect(attribute!.required ?? false).toBe(false);
      expect(attribute!.options?.map((o) => o.value)).toEqual([...BODY_STATES]);
    }
  });

  it('donanım çoklu seçim, en az 12 seçenek', () => {
    const equipment = cars.attributes?.find((a) => a.key === 'equipment');
    expect(equipment?.type).toBe('MULTISELECT');
    expect(equipment!.options!.length).toBeGreaterThanOrEqual(12);
  });
});

describe('ikinci el ve moda ağacı (giydirme c2)', () => {
  const leaves = (node: SeedCategory): SeedCategory[] =>
    node.children?.length ? node.children.flatMap(leaves) : [node];

  it('kök adı "İkinci El"', () => {
    expect(find(CATALOG, 'secondHand')!.name).toEqual({
      tr: 'İkinci El',
      bg: 'Втора употреба',
      en: 'Second-hand',
    });
  });

  it('moda ilk seviyeleri gruplu: her grup en az iki yapraklı, anahtarlar üstün önekiyle', () => {
    for (const key of [
      'fashion.women',
      'fashion.men',
      'fashion.kids',
      'fashion.shoes',
      'fashion.bags',
    ]) {
      const node = find(CATALOG, key)!;
      expect(node.children?.length, key).toBeGreaterThanOrEqual(2);
      for (const group of node.children!) {
        expect(group.key.startsWith(`${key}.`), group.key).toBe(true);
        expect(group.children?.length, group.key).toBeGreaterThanOrEqual(2);
        for (const leaf of group.children!) {
          expect(leaf.key.startsWith(`${group.key}.`), leaf.key).toBe(true);
          expect(leaf.children ?? []).toHaveLength(0);
        }
      }
    }
  });

  it('ikinci el alt kategorileri yapraklı; elektroniğin eski yaprakları yerinde', () => {
    for (const key of ['secondHand.electronics', 'secondHand.home', 'secondHand.hobby']) {
      expect(leaves(find(CATALOG, key)!).length, key).toBeGreaterThanOrEqual(4);
    }
    expect(find(CATALOG, 'secondHand.electronics.phones')).toBeDefined();
    expect(find(CATALOG, 'secondHand.electronics.computers')).toBeDefined();
  });

  it('bütün anahtarlar tekil; her adın üç dili dolu', () => {
    const all: SeedCategory[] = [];
    const walk = (nodes: readonly SeedCategory[]) =>
      nodes.forEach((n) => {
        all.push(n);
        walk(n.children ?? []);
      });
    walk(CATALOG);
    const keys = all.map((n) => n.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const node of all) {
      for (const locale of ['tr', 'bg', 'en'] as const) {
        expect(node.name[locale].trim().length, `${node.key}.${locale}`).toBeGreaterThan(0);
      }
    }
  });
});
