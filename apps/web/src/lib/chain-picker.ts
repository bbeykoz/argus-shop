import type { SearchResult } from './listing-api';
import type { FilterAttribute, SearchState } from './search-url';

export interface PickerItem {
  readonly value: string;
  readonly label: string;
  readonly count: number;
  readonly href: string;
}

/**
 * Sırada seçilecek alan: zincirde üstlerinin hepsi tek değerle seçili, kendisi seçilmemiş ilk
 * alan (önce marka, sonra seri, sonra model). Birden çok marka seçiliyse adım yoktur.
 */
export function nextInChain(
  chain: readonly FilterAttribute[],
  state: SearchState,
): FilterAttribute | null {
  for (const attribute of chain) {
    const count = state.attributes[attribute.key]?.values?.length ?? 0;
    if (count === 0) return attribute;
    if (count > 1) return null;
  }
  return null;
}

/**
 * Seçenekler ilan sayılarıyla: önce ilanı olanlar (çoktan aza), sonra katalogdaki sırayla
 * diğerleri. Katalog listesi alınamadıysa yalnızca sayımı olanlar.
 */
export function pickerItems(
  attribute: FilterAttribute,
  options: readonly { readonly value: string; readonly label: string }[] | null,
  facets: SearchResult['facets'] | null,
  hrefOf: (value: string) => string,
): PickerItem[] {
  const facet = facets?.attributes.find((f) => f.key === attribute.key);
  const buckets = facet && 'buckets' in facet ? facet.buckets : [];
  const counts = new Map(buckets.map((b) => [b.value, b.count]));
  const all = options ?? buckets.map((b) => ({ value: b.value, label: b.label ?? b.value }));
  return all
    .map(({ value, label }) => ({
      value,
      label,
      count: counts.get(value) ?? 0,
      href: hrefOf(value),
    }))
    .sort((a, b) => b.count - a.count);
}
