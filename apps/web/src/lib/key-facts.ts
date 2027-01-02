import { columnsForCategoryKey } from '@argus/config';

/** Başlıkta zaten yazan alanlar. */
const IN_TITLE: ReadonlySet<string> = new Set(['brand', 'series', 'model']);
const COUNT = 6;
/** Uzun metin kutucuğa sığmaz. */
const MAX_LENGTH = 24;

/**
 * Galerinin altındaki öne çıkan bilgiler (görsel 2): önce kökün tablo sütunları (yıl, km, m², oda),
 * sonra kalan alanlar. Üçerli satırlar dolsun diye altı ya da üç tane.
 */
export function keyFacts<
  T extends { readonly key: string; readonly type: string; readonly label?: string | null },
>(root: string, attributes: readonly T[]): readonly T[] {
  const fitting = rankedFacts(root, attributes);
  const count = fitting.length >= COUNT ? COUNT : Math.floor(fitting.length / 3) * 3;
  return fitting.slice(0, count);
}

/** Kutucuğa sığan alanlar, önemlisi önce; sayısı sınırsız. */
export function rankedFacts<
  T extends { readonly key: string; readonly type: string; readonly label?: string | null },
>(root: string, attributes: readonly T[]): readonly T[] {
  const order = columnsForCategoryKey(root).map((column) => column.key);
  const rank = (key: string) => (order.includes(key) ? order.indexOf(key) : order.length);
  return attributes
    .filter(
      (a) => !IN_TITLE.has(a.key) && a.type !== 'TEXT' && (a.label ?? '').length <= MAX_LENGTH,
    )
    .toSorted((a, b) => rank(a.key) - rank(b.key));
}
