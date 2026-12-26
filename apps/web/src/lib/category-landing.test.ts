import { categoryLanding } from '@argus/config';
import { describe, expect, it } from 'vitest';
import { fillShowcase, finderCategories, isLanding } from './category-landing';
import type { CategoryNode } from './listing-api';

const node = (key: string, children: CategoryNode[] = []): CategoryNode => ({
  id: `id-${key}`,
  key,
  name: key,
  slug: key.split('.').at(-1)!,
  listingType: 'VEHICLE',
  icon: null,
  children,
});
const TREE = [
  node('vehicles', [node('vehicles.cars'), node('vehicles.motorcycles')]),
  node('parts'),
];

describe('kök kategori girişi', () => {
  it('yalnızca süzgeçsiz ilk sayfada açılır', () => {
    const plain = { categoryId: 'id-vehicles', attributes: {} };
    expect(isLanding(plain)).toBe(true);
    expect(isLanding({ ...plain, page: 1 })).toBe(true);
    expect(isLanding({ ...plain, tab: 'land' })).toBe(true);
    expect(isLanding({ ...plain, page: 2 })).toBe(false);
    expect(isLanding({ ...plain, q: 'bmw' })).toBe(false);
    expect(isLanding({ ...plain, priceMax: 5 })).toBe(false);
    expect(isLanding({ ...plain, attributes: { km: { max: 5 } } })).toBe(false);
    // Sıralama ya da görünüş seçen kişi sonuçlara bakıyordur.
    expect(isLanding({ ...plain, sort: 'newest' })).toBe(false);
  });

  it('seçicinin sekmeleri yapılandırma sırasıyla; markette kapalı olan görünmez', () => {
    const landing = categoryLanding('vehicles')!;
    const list = finderCategories(landing, TREE[0]!, new Map([['id-vehicles.cars', 7]]), (n) => {
      return `/${n.slug}`;
    });
    expect(list).toEqual([
      {
        id: 'id-vehicles.cars',
        key: 'vehicles.cars',
        name: 'vehicles.cars',
        href: '/cars',
        count: 7,
      },
      {
        id: 'id-vehicles.motorcycles',
        key: 'vehicles.motorcycles',
        name: 'vehicles.motorcycles',
        href: '/motorcycles',
        count: 0,
      },
    ]);
  });

  it('vitrin eksikse yeni ilanlarla dolar; aynı ilan iki kez ve fotoğrafsız ilan çıkmaz', () => {
    const card = (id: string, cover: string | null = 'x') => ({ id, cover });
    const paid = [card('a'), card('b')];
    const fresh = [card('b'), card('c', null), card('d'), card('e')];
    expect(fillShowcase(paid, fresh, 3)).toEqual({ paid, fresh: [card('d')] });
    expect(fillShowcase(paid, fresh, 1)).toEqual({ paid: [card('a')], fresh: [] });
  });
});
