import { describe, expect, it } from 'vitest';
import {
  categoryLeaves,
  categoryTrail,
  searchCategories,
  type CategoryTreeNode,
} from './category-search';

const node = (id: string, name: string, children: CategoryTreeNode[] = []): CategoryTreeNode => ({
  id,
  key: `key.${id}`,
  icon: null,
  name,
  listingType: 'PHYSICAL' as const,
  children,
});

const tree = [
  node('v', 'Vasıta', [node('v.c', 'Otomobil'), node('v.m', 'Motosiklet')]),
  node('f', 'Moda', [node('f.k', 'Çocuk'), node('f.s', 'Ayakkabı')]),
  node('bg', 'Автомобили', [node('bg.c', 'Леки коли')]),
  node('e', 'Elektronik'),
];

describe('kategori araması', () => {
  const leaves = categoryLeaves(tree);

  it('yalnızca yapraklar, yollarıyla', () => {
    expect(leaves.map((l) => l.id)).toEqual(['v.c', 'v.m', 'f.k', 'f.s', 'bg.c', 'e']);
    expect(leaves.find((l) => l.id === 'f.k')).toMatchObject({ key: 'key.f.k', parents: ['Moda'] });
  });

  it('aksan, harf büyüklüğü ve Kiril/Latin farkı önemsiz', () => {
    expect(searchCategories(leaves, 'cocuk').map((l) => l.id)).toEqual(['f.k']);
    expect(searchCategories(leaves, 'VASITA').map((l) => l.id)).toEqual(['v.c', 'v.m']);
    expect(searchCategories(leaves, 'avtomobili leki').map((l) => l.id)).toEqual(['bg.c']);
    expect(searchCategories(leaves, 'ayakkabı moda').map((l) => l.id)).toEqual(['f.s']);
  });

  it('kelime başından eşleşir; adı sorguyla başlayan önce', () => {
    expect(searchCategories(leaves, 'mobil')).toEqual([]);
    expect(searchCategories(leaves, 'mo').map((l) => l.id)).toEqual(['v.m', 'f.k', 'f.s']);
    expect(searchCategories(leaves, '  ')).toEqual([]);
    expect(searchCategories(leaves, 'o', 1)).toHaveLength(1);
  });

  it('kökten kategoriye iz', () => {
    expect(categoryTrail(tree, 'f.s').map((n) => n.id)).toEqual(['f', 'f.s']);
    expect(categoryTrail(tree, 'yok')).toEqual([]);
  });
});
