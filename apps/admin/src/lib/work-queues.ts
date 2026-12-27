import { NAV_ITEMS, type NavKey } from './staff';

/** Bekleyen iş sayısı (API `WorkQueuesService`); anahtar menü bölümüdür. */
export interface WorkQueue {
  readonly key: NavKey;
  readonly count: number;
}

/** Özetteki sıra: işi olan kuyruklar çoktan aza, sonra boş olanlar menü sırasıyla. */
export function sortQueues(queues: readonly WorkQueue[]) {
  return queues
    .flatMap((queue) => {
      const item = NAV_ITEMS.find(({ key }) => key === queue.key);
      return item ? [{ ...queue, path: item.path }] : [];
    })
    .toSorted((a, b) => b.count - a.count);
}
