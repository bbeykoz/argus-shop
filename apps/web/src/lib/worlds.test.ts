import { worldById } from '@argus/config';
import { describe, expect, it } from 'vitest';
import type { CategoryNode } from './listing-api';
import { worldCounts, worldRoots } from './worlds';

const node = (id: string, key: string): CategoryNode => ({
  id,
  key,
  name: key,
  slug: key.toLowerCase(),
  listingType: 'PHYSICAL',
  icon: null,
  children: [],
});

const tree = [
  node('v', 'vehicles'),
  node('r', 'realEstate'),
  node('s', 'secondHand'),
  node('f', 'fashion'),
  node('d', 'digital'),
  node('j', 'jobs'),
];

describe('worldCounts', () => {
  it('kök kategori sayıları dünyalara toplanır; mağaza sayısı ayrıca verilir', () => {
    const facets = [
      { id: 'v', count: 5 },
      { id: 'r', count: 2 },
      { id: 'f', count: 4 },
      { id: 'd', count: 7 },
      { id: 'unknown', count: 9 },
    ];
    expect(worldCounts(facets, tree, 3)).toEqual({
      classifieds: 7,
      secondhand: 4,
      stores: 3,
      games: 7,
    });
  });

  it('boş market: hepsi 0', () => {
    expect(worldCounts([], tree, 0)).toEqual({
      classifieds: 0,
      secondhand: 0,
      stores: 0,
      games: 0,
    });
  });
});

describe('worldRoots', () => {
  it('yapılandırma sırasıyla; markette olmayan kök atlanır', () => {
    expect(worldRoots(worldById('classifieds')!, tree).map((c) => c.key)).toEqual([
      'vehicles',
      'realEstate',
      'jobs',
    ]);
    expect(worldRoots(worldById('stores')!, tree)).toEqual([]);
  });
});
