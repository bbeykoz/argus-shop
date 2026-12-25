import { WORLD_IDS, WORLDS, type WorldConfig, type WorldId } from '@argus/config';
import type { Locale } from '@argus/types';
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

/** Mağazalar sayfasının bu dildeki adres parçası (araç çubuğu ve kategori yolu; giydirme d4). */
export function storesWorldSlug(locale: Locale): string {
  return WORLDS.find((world) => world.template === 'store')!.slugs[locale];
}

/** Dünyanın bu markette görünen kök kategorileri, yapılandırmadaki sırayla. */
export function worldRoots(world: WorldConfig, tree: readonly CategoryNode[]): CategoryNode[] {
  return world.rootKeys.flatMap((key) => tree.filter((c) => c.key === key));
}

/**
 * "İlanları Keşfet" (giydirme c2): dünyanın köklerinden gelen listeler sırayla karıştırılır
 * (birinden bir, ötekinden bir). Aynı ilan bir kez; en fazla `max` öğe.
 */
export function interleave<T extends { readonly id: string }>(
  lists: readonly (readonly T[])[],
  max: number,
): T[] {
  const result: T[] = [];
  const seen = new Set<string>();
  const longest = Math.max(0, ...lists.map((list) => list.length));
  for (let i = 0; i < longest && result.length < max; i += 1) {
    for (const list of lists) {
      const item = list[i];
      if (!item || seen.has(item.id)) continue;
      seen.add(item.id);
      result.push(item);
      if (result.length >= max) break;
    }
  }
  return result;
}
