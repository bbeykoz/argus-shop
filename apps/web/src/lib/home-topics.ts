import { categoryLook, HOME_TOPICS, type CategoryLook } from '@argus/config';
import type { CategoryNode } from './listing-api';

/** Karo sayısı: telefonda iki, geniş ekranda dört sütun; son satır hep dolu. */
export const HOME_TOPIC_COUNT = 8;

export interface HomeTopic {
  readonly id: string;
  readonly name: string;
  /** Kökten bu kategoriye adres parçaları. */
  readonly path: readonly string[];
  readonly look: CategoryLook;
}

/** Ana sayfanın popüler kategorileri: markette görünenler, yapılandırmadaki sırayla. */
export function homeTopics(
  tree: readonly CategoryNode[],
  keys: readonly string[] = HOME_TOPICS,
): HomeTopic[] {
  const byKey = new Map<string, HomeTopic>();
  const walk = (nodes: readonly CategoryNode[], base: readonly string[]) => {
    for (const { id, key, name, icon, slug, children } of nodes) {
      const path = [...base, slug];
      byKey.set(key, { id, name, path, look: categoryLook(key, icon) });
      walk(children, path);
    }
  };
  walk(tree, []);
  return keys.flatMap((key) => byKey.get(key) ?? []).slice(0, HOME_TOPIC_COUNT);
}
