import { WORLD_IDS, WORLDS, type WorldConfig, type WorldId } from '@argus/config';
import type { CategoryNode } from './listing-api';

/**
 * Dünya sayıları (giydirme a): kategorisiz aramanın kök kategori sayımları dünyalara toplanır;
 * mağaza dünyası kategoriye bağlı olmadığından sayısı ayrı aramadan gelir.
 */
export function worldCounts(
  facets: readonly { readonly id: string; readonly count: number }[],
  tree: readonly CategoryNode[],
  storeCount: number,
): Record<WorldId, number> {
  const keyById = new Map(tree.map((c) => [c.id, c.key]));
  const counts = Object.fromEntries(WORLD_IDS.map((id) => [id, 0])) as Record<WorldId, number>;
  for (const facet of facets) {
    const key = keyById.get(facet.id);
    const world = key ? WORLDS.find((w) => w.rootKeys.includes(key)) : undefined;
    if (world) counts[world.id] += facet.count;
  }
  counts.stores = storeCount;
  return counts;
}

/** Dünyanın bu markette görünen kök kategorileri, yapılandırmadaki sırayla. */
export function worldRoots(world: WorldConfig, tree: readonly CategoryNode[]): CategoryNode[] {
  return world.rootKeys.flatMap((key) => tree.filter((c) => c.key === key));
}
