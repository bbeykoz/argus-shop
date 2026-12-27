import { foldForComparison } from '@argus/i18n/client';
import type { ListingType } from '@argus/types';

export interface CategoryTreeNode {
  readonly id: string;
  /** Rengi ve simgesi için kategori anahtarı. */
  readonly key: string;
  readonly icon: string | null;
  readonly name: string;
  readonly listingType: ListingType;
  readonly children: readonly CategoryTreeNode[];
}

/** İlan verilebilen (alt kategorisi olmayan) kategori ve kökten yolu. */
export interface CategoryLeaf {
  readonly id: string;
  readonly key: string;
  readonly icon: string | null;
  readonly name: string;
  readonly listingType: ListingType;
  /** Kökten üst kategoriye adlar (yaprak hariç). */
  readonly parents: readonly string[];
  readonly folded: string;
}

export function categoryLeaves(tree: readonly CategoryTreeNode[]): CategoryLeaf[] {
  const result: CategoryLeaf[] = [];
  const walk = (nodes: readonly CategoryTreeNode[], parents: readonly string[]) => {
    for (const node of nodes) {
      if (node.children.length === 0) {
        result.push({
          id: node.id,
          key: node.key,
          icon: node.icon,
          name: node.name,
          listingType: node.listingType,
          parents,
          folded: foldForComparison([...parents, node.name].join(' ')),
        });
      } else {
        walk(node.children, [...parents, node.name]);
      }
    }
  };
  walk(tree, []);
  return result;
}

/**
 * Kategori araması: sorgunun her kelimesi yolda geçmeli. Aksan, büyük/küçük harf ve Kiril/Latin
 * yazım farkı önemsiz ("avtomobili" = "Автомобили", "cocuk" = "Çocuk"). Adı sorguyla başlayan
 * kategori önce gelir.
 */
export function searchCategories(
  leaves: readonly CategoryLeaf[],
  query: string,
  limit = 20,
): CategoryLeaf[] {
  const words = foldForComparison(query).split(' ').filter(Boolean);
  if (words.length === 0) return [];
  const haystack = (leaf: CategoryLeaf) => ` ${leaf.folded}`;
  const matches = leaves.filter((leaf) =>
    words.every((word) => haystack(leaf).includes(` ${word}`)),
  );
  const first = words[0]!;
  const rank = (leaf: CategoryLeaf) => (foldForComparison(leaf.name).startsWith(first) ? 0 : 1);
  return matches.sort((a, b) => rank(a) - rank(b)).slice(0, limit);
}

/** Kökten verilen kategoriye kadar düğümler; yoksa boş. */
export function categoryTrail(tree: readonly CategoryTreeNode[], id: string): CategoryTreeNode[] {
  for (const node of tree) {
    if (node.id === id) return [node];
    const rest = categoryTrail(node.children, id);
    if (rest.length > 0) return [node, ...rest];
  }
  return [];
}
