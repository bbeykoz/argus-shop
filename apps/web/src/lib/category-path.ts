import type { CategoryNode } from './listing-api';

/**
 * Kök adresin kategori kısmı: parçalar kökten ağaçta yürünür (`vasita/otomobil`); kalan parçalar
 * (marka, model, oyun) ayrıca döner. Alt kategoriyle aynı adlı oyunda kategori kazanır. İlk parça
 * kök kategori değilse null.
 */
export function walkCategoryPath(
  roots: readonly CategoryNode[],
  joined: string,
): { readonly trail: readonly CategoryNode[]; readonly rest: readonly string[] } | null {
  const segments = joined.split('/').filter(Boolean);
  let nodes = roots;
  const trail: CategoryNode[] = [];
  let index = 0;
  for (; index < segments.length; index += 1) {
    const node = nodes.find((n) => n.slug === segments[index]);
    if (!node) break;
    trail.push(node);
    nodes = node.children;
  }
  return trail.length > 0 ? { trail, rest: segments.slice(index) } : null;
}
