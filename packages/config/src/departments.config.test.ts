import { describe, expect, it } from 'vitest';
import {
  DEPARTMENT_IDS,
  DEPARTMENTS,
  isDepartmentId,
  resolveDepartments,
} from './departments.config.js';

interface Node {
  readonly key: string;
  readonly children: readonly Node[];
}
const node = (key: string, children: readonly Node[] = []): Node => ({ key, children });

describe('mağaza bölümleri (giydirme d4)', () => {
  it('on bir bölüm, araç çubuğundaki sırayla', () => {
    expect(DEPARTMENTS.map((d) => d.id)).toEqual([...DEPARTMENT_IDS]);
    expect(DEPARTMENT_IDS).toEqual([
      'women',
      'men',
      'kids',
      'home',
      'supermarket',
      'cosmetics',
      'shoesBags',
      'electronics',
      'accessories',
      'sports',
      'books',
    ]);
    expect(isDepartmentId('women')).toBe(true);
    expect(isDepartmentId('toString')).toBe(false);
  });

  it('grup kimliği bölümde tekil; her grubun kategorisi ya da seçenekleri var', () => {
    for (const { id, groups } of DEPARTMENTS) {
      expect(new Set(groups.map((g) => g.id)).size, id).toBe(groups.length);
      for (const group of groups) {
        expect(Boolean(group.category) || (group.options?.length ?? 0) > 0, group.id).toBe(true);
        expect(new Set(group.options).size, group.id).toBe(group.options?.length ?? 0);
      }
    }
  });

  it('seçeneksiz grup kategorinin alt kategorilerini alır; yaprakta kategorinin kendisi', () => {
    const tree = [
      node('supermarket', [
        node('supermarket.food', [node('supermarket.food.a'), node('supermarket.food.b')]),
        node('supermarket.drinks'),
      ]),
    ];
    const market = resolveDepartments(tree).find((d) => d.id === 'supermarket')!;
    expect(market.groups.map((g) => [g.id, g.category?.key, g.options.map((o) => o.key)])).toEqual([
      ['food', 'supermarket.food', ['supermarket.food.a', 'supermarket.food.b']],
      ['drinks', 'supermarket.drinks', ['supermarket.drinks']],
    ]);
  });

  it('kart fotoğrafının kategorisi ağaçta varsa çözülür, yoksa bölümün tamamı kullanılır', () => {
    const women = node('fashion.women', [node('fashion.women.outerwear')]);
    const skincare = node('cosmetics', [node('cosmetics.skincare')]);
    const covers = (tree: readonly Node[]) =>
      new Map(resolveDepartments(tree).map((d) => [d.id, d.cover?.key ?? null]));
    expect(covers([women, skincare]).get('women')).toBe('fashion.women');
    expect(covers([women, skincare]).get('cosmetics')).toBeNull();
    expect(covers([skincare]).get('women')).toBeNull();
    const keys = DEPARTMENTS.flatMap((d) => d.cover ?? []);
    expect(keys).toEqual(['fashion.women', 'fashion.men']);
  });

  it('markette olmayan kategori düşer; boş grup ve boş bölüm çıkmaz', () => {
    expect(resolveDepartments([])).toEqual([]);
    const tree = [
      node('fashion', [
        node('fashion.bags', [
          node('fashion.bags.accessories', [node('fashion.bags.accessories.watches')]),
        ]),
      ]),
    ];
    const resolved = resolveDepartments(tree);
    expect(resolved.map((d) => d.id)).toContain('accessories');
    expect(resolved.map((d) => d.id)).not.toContain('supermarket');
    for (const department of resolved) {
      expect(department.groups.length).toBeGreaterThan(0);
      for (const group of department.groups) expect(group.options.length).toBeGreaterThan(0);
    }
  });
});
