import { describe, expect, it } from 'vitest';
import {
  bulkCategories,
  chunks,
  creatable,
  draftsOf,
  faulty,
  matchPhotos,
  photoCode,
  type BulkUploadProduct,
  type BulkUploadResult,
} from './bulk-upload';
import type { CategoryTreeNode } from './category-search';

const deposit = {
  enabled: true,
  categories: ['vehicles', 'machines'],
  minBps: 100,
  maxBps: 1000,
  minMinor: 1,
  maxMinor: 100,
} as unknown as Parameters<typeof bulkCategories>[1];

const node = (
  key: string,
  listingType: CategoryTreeNode['listingType'],
  children: CategoryTreeNode[] = [],
): CategoryTreeNode => ({ id: key, key, icon: null, name: key, listingType, children });

const product = (over: Partial<BulkUploadProduct>): BulkUploadProduct => ({
  code: 'TS-1',
  line: 2,
  title: 'Tişört',
  price: null,
  stock: 1,
  variants: 0,
  issues: [],
  listingId: null,
  status: null,
  ...over,
});

describe('toplu yükleme', () => {
  it('yalnızca kargoyla satılan ürün kategorileri kalır; boşalan dal düşer', () => {
    const tree = [
      node('fashion', 'PHYSICAL', [node('fashion.shoes', 'PHYSICAL')]),
      node('machines', 'PHYSICAL', [node('machines.crane', 'PHYSICAL')]),
      node('services', 'SERVICE', [node('services.repair', 'SERVICE')]),
      node('mixed', 'PHYSICAL', [node('mixed.code', 'DIGITAL'), node('mixed.box', 'PHYSICAL')]),
    ];
    const result = bulkCategories(tree, deposit);
    expect(result.map((n) => n.key)).toEqual(['fashion', 'mixed']);
    expect(result[1]!.children.map((n) => n.key)).toEqual(['mixed.box']);
  });

  it('ürünler: oluşturulacak, hatalı ve fotoğraf bekleyen', () => {
    const fresh = product({});
    const broken = product({ code: 'B', issues: [{ line: 3, column: 'Fiyat', code: 'required' }] });
    const draft = product({ code: 'C', listingId: 'x', status: 'DRAFT' });
    const live = product({ code: 'D', listingId: 'y', status: 'ACTIVE' });
    const result: BulkUploadResult = {
      ignored: [],
      missing: [],
      created: 0,
      maxDrafts: 10,
      products: [fresh, broken, draft, live],
    };
    expect(creatable(result)).toEqual([fresh]);
    expect(faulty(result)).toEqual([broken]);
    expect(draftsOf(result)).toEqual([draft]);
  });

  it('fotoğraf adından kod ve sıra okunur', () => {
    const codes = new Set(['TS', 'TS-10', 'ÇANTA 5', 'A1']);
    expect(photoCode('ts.jpg', codes)).toEqual({ code: 'TS', order: 0 });
    expect(photoCode('TS-2.JPG', codes)).toEqual({ code: 'TS', order: 2 });
    // Kodun kendisi sayıyla bitiyorsa sıra sanılmaz.
    expect(photoCode('TS-10.jpg', codes)).toEqual({ code: 'TS-10', order: 0 });
    expect(photoCode('TS-10_3.webp', codes)).toEqual({ code: 'TS-10', order: 3 });
    expect(photoCode('ts (4).png', codes)).toEqual({ code: 'TS', order: 4 });
    // macOS'un ayrık harfli adı.
    expect(photoCode('çanta 5 - 1.jpg'.normalize('NFD'), codes)).toEqual({
      code: 'ÇANTA 5',
      order: 1,
    });
    // Ayraçsız rakam kodun parçasıdır.
    expect(photoCode('A12.jpg', codes)).toBeNull();
    expect(photoCode('IMG_0001.jpg', codes)).toBeNull();
  });

  it('fotoğraflar ürün ve sıraya göre dizilir; fazlası ve eşleşmeyeni ayrılır', () => {
    const files = ['B-1.jpg', 'A-3.jpg', 'A.jpg', 'A-2.jpg', 'x.jpg'].map((name) => ({ name }));
    const result = matchPhotos(files, ['A', 'B'], new Map([['A', 1]]), 3);
    expect(result.matched.map(({ code, files: own }) => [code, own.map((f) => f.name)])).toEqual([
      ['A', ['A.jpg', 'A-2.jpg']],
      ['B', ['B-1.jpg']],
    ]);
    expect(result.extra).toEqual(['A-3.jpg']);
    expect(result.unmatched).toEqual(['x.jpg']);
  });

  it('listeyi parçalara böler', () => {
    expect(chunks([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunks([], 2)).toEqual([]);
  });
});
