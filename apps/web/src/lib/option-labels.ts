import type { OptionsOf } from './attribute-chain';
import type { SearchResult } from './listing-api';
import type { AttributeFilter, FilterAttribute } from './search-url';

/**
 * Seçili seçeneklerin adları, `alan:değer` anahtarıyla. Ad arama sonucundan gelir; sonuçta ilanı
 * olmayan seçim için katalog listesine bakılır (yoksa ekranda "electric" gibi ham değer kalırdı).
 */
export async function optionLabels(input: {
  readonly attributes: readonly FilterAttribute[];
  readonly filters: Readonly<Record<string, AttributeFilter>>;
  readonly facets: SearchResult['facets'] | null;
  readonly optionsOf: OptionsOf;
}): Promise<ReadonlyMap<string, string>> {
  const { attributes, filters, facets, optionsOf } = input;
  const labels = new Map<string, string>();
  await Promise.all(
    attributes.map(async ({ key, type, dependsOn }) => {
      const values = filters[key]?.values ?? [];
      if (values.length === 0 || (type !== 'SELECT' && type !== 'MULTISELECT')) return;
      const facet = facets?.attributes.find((f) => f.key === key);
      const add = (options: readonly { value: string; label: string | null }[]) => {
        for (const { value, label } of options) {
          if (label && values.includes(value)) labels.set(`${key}:${value}`, label);
        }
      };
      if (facet && 'buckets' in facet) add(facet.buckets);
      if (values.every((value) => labels.has(`${key}:${value}`))) return;
      const parents = dependsOn ? (filters[dependsOn]?.values ?? []) : [null];
      const lists = await Promise.all(parents.map((parent) => optionsOf(key, parent)));
      for (const list of lists) add(list ?? []);
    }),
  );
  return labels;
}

export interface Total {
  readonly value: number;
  readonly exact: boolean;
}

/**
 * Seçenek panelinin düğmesindeki ilan sayısı: seçilenlerin toplamı; seçim yoksa bu bilgiyi hiç
 * yazmamış ilanları da sayan genel toplam (bilinmiyorsa null).
 */
export function optionTotal(
  options: readonly { readonly value: string; readonly count: number }[],
  chosen: ReadonlySet<string>,
  all: Total | null,
): Total | null {
  if (chosen.size === 0) return all;
  const value = options.reduce((sum, o) => (chosen.has(o.value) ? sum + o.count : sum), 0);
  return { value, exact: true };
}
