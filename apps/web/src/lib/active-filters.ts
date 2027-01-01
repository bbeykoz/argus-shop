import type { AttributeFilter, FilterAttribute, SearchState } from './search-url';

const isSet = (filter: AttributeFilter | undefined): filter is AttributeFilter =>
  Boolean(filter?.values?.length) || filter?.min !== undefined || filter?.max !== undefined;

/**
 * Bir alanın süzgecini değiştirir. Altındaki alanların (marka → seri → model) seçimi ve sayfa
 * numarası düşer: eski seçim yeni üstle sonuç vermez.
 */
export function withAttribute(
  state: SearchState,
  attributes: readonly FilterAttribute[],
  key: string,
  filter: AttributeFilter,
): SearchState {
  const { page: _page, ...first } = state;
  const next: Record<string, AttributeFilter> = { ...state.attributes };
  // Katalogda döngü olsa da sayfa açılır.
  const dropped = new Set([key]);
  const drop = (parent: string) => {
    for (const child of attributes.filter((a) => a.dependsOn === parent)) {
      if (dropped.has(child.key)) continue;
      dropped.add(child.key);
      delete next[child.key];
      drop(child.key);
    }
  };
  drop(key);
  if (isSet(filter)) next[key] = filter;
  else delete next[key];
  return { ...first, attributes: next };
}

/** Kategori alanı dışındaki süzgeçler, çip sırasıyla. */
const FLAGS = [
  'like',
  'drawn',
  'business',
  'safePay',
  'store',
  'freeShipping',
  'topRated',
  'fast',
  'priceDrop',
  'photos',
  'noReplaced',
  'noPaint',
  'since',
] as const;
export type FlagKey = (typeof FLAGS)[number];

export type ActiveFilter = {
  readonly id: string;
  /** Çipe basınca gidilecek durum: yalnızca bu süzgeç kalkar. */
  readonly next: SearchState;
} & (
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'option'; readonly attribute: FilterAttribute; readonly value: string }
  | { readonly kind: 'range'; readonly attribute: FilterAttribute; readonly range: AttributeFilter }
  | { readonly kind: 'price' }
  | { readonly kind: 'flag'; readonly flag: FlagKey }
);

/** Seçili süzgeçler. Kategori, yer, sıralama, görünüm ve sayfa süzgeç çipi değildir. */
export function activeFilters(
  state: SearchState,
  attributes: readonly FilterAttribute[],
): ActiveFilter[] {
  const { page: _page, ...first } = state;
  const filters: ActiveFilter[] = [];
  if (first.q) {
    const { q, ...next } = first;
    filters.push({ id: 'q', kind: 'text', text: q!, next });
  }
  for (const attribute of attributes) {
    const filter = state.attributes[attribute.key];
    if (!isSet(filter)) continue;
    const { key } = attribute;
    if (!filter.values) {
      const next = withAttribute(state, attributes, key, {});
      filters.push({ id: key, kind: 'range', attribute, range: filter, next });
      continue;
    }
    for (const value of filter.values) {
      const values = filter.values.filter((v) => v !== value);
      // Birden çok değerden biri kalkınca altındaki seçimler sayfada ayıklanır (settleChain).
      const next =
        values.length > 0
          ? { ...first, attributes: { ...state.attributes, [key]: { values } } }
          : withAttribute(state, attributes, key, {});
      filters.push({ id: `${key}:${value}`, kind: 'option', attribute, value, next });
    }
  }
  if (first.priceMin !== undefined || first.priceMax !== undefined) {
    const { priceMin: _min, priceMax: _max, ...next } = first;
    filters.push({ id: 'price', kind: 'price', next });
  }
  for (const flag of FLAGS) {
    if (first[flag] === undefined) continue;
    const { [flag]: _flag, ...next } = first;
    filters.push({ id: flag, kind: 'flag', flag, next });
  }
  return filters;
}
