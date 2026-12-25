import type { Locale, Market } from '@argus/types';
import type { ApiClient } from './api/client';
import type { CategoryNode } from './api/listing-types';

/** Kategori ağacı market ve dil başına bir kez çekilir (oturum boyunca değişmez). */
const cache = new Map<string, Promise<readonly CategoryNode[] | null>>();

export function loadCategories(
  api: ApiClient,
  market: Market,
  locale: Locale,
): Promise<readonly CategoryNode[] | null> {
  const key = `${market}:${locale}`;
  let entry = cache.get(key);
  if (!entry) {
    entry = api
      .request<CategoryNode[]>('/v1/categories', { auth: false })
      .then((result) => (result.ok ? result.data : null));
    cache.set(key, entry);
    // Hata önbellekte kalmasın: sonraki çağrı yeniden dener.
    void entry.then((tree) => {
      if (!tree) cache.delete(key);
    });
  }
  return entry;
}

export function clearCategoryCache(): void {
  cache.clear();
}

/** Ağaçta kategori ve kökten ona yol; yoksa null. */
export function findCategory(
  tree: readonly CategoryNode[],
  id: string,
  path: readonly CategoryNode[] = [],
): { node: CategoryNode; path: readonly CategoryNode[] } | null {
  for (const node of tree) {
    if (node.id === id) return { node, path: [...path, node] };
    const found = findCategory(node.children, id, [...path, node]);
    if (found) return found;
  }
  return null;
}

/** Katalogdaki simge adları (lucide) → Ionicons. Bilinmeyen ad genel simgeye düşer. */
const ICONS = {
  basket: 'basket-outline',
  book: 'book-outline',
  briefcase: 'briefcase-outline',
  car: 'car-outline',
  gamepad: 'game-controller-outline',
  home: 'home-outline',
  paw: 'paw-outline',
  shirt: 'shirt-outline',
  sparkles: 'sparkles-outline',
  'shopping-bag': 'bag-handle-outline',
  tool: 'hammer-outline',
  truck: 'bus-outline',
  wrench: 'construct-outline',
} as const;

export type CategoryIcon = (typeof ICONS)[keyof typeof ICONS] | 'pricetag-outline';

export function categoryIcon(name: string | null): CategoryIcon {
  return (name && ICONS[name as keyof typeof ICONS]) || 'pricetag-outline';
}
