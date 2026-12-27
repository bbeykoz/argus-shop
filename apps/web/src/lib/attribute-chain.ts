import type { AttributeFilter, FilterAttribute } from './search-url';

export interface ChainOption {
  readonly value: string;
  readonly label: string;
}
/** Alanın seçenekleri; bağımlı alanda üst seçimin altındakiler. Liste alınamazsa null. */
export type OptionsOf = (
  key: string,
  parent: string | null,
) => Promise<readonly ChainOption[] | null>;

/**
 * Bağımlı alan zincirini (marka → seri → model) tutarlı hâle getirir: yoldaki her değer katalogda
 * olmalı (yoksa null, sayfa 404 döner), seçili üstün altında olmayan değer düşer. Seçenek değeri
 * üstünün önekini taşır; taşımayan (panelden eklenen) değer için liste sorulur. Tek üst seçimde de
 * sorulur: bir değer başka bir değerin öneki olabilir (`metin2`, `metin2-pvp`).
 */
export async function settleChain(input: {
  readonly chain: readonly FilterAttribute[];
  readonly filters: Readonly<Record<string, AttributeFilter>>;
  /** Zincirin yolda yazılı kısmı. */
  readonly inPath: number;
  readonly optionsOf: OptionsOf;
}): Promise<{
  readonly filters: Readonly<Record<string, AttributeFilter>>;
  /** Yoldaki değerlerin etiketleri. */
  readonly labels: readonly string[];
} | null> {
  const filters = { ...input.filters };
  const labels: string[] = [];
  let parents: readonly (string | null)[] = [null];
  for (const [depth, { key }] of input.chain.entries()) {
    const values = filters[key]?.values ?? [];
    if (values.length === 0 || parents.length === 0) {
      delete filters[key];
      parents = [];
      continue;
    }
    const written = depth < input.inPath;
    const trusted = (value: string) =>
      parents.some((parent) => parent === null || value.startsWith(`${parent}-`));
    let kept = values;
    const single = parents.length === 1 && parents[0] !== null;
    if (written || single || !values.every(trusted)) {
      const lists = await Promise.all(parents.map((parent) => input.optionsOf(key, parent)));
      const known = new Map(lists.flatMap((l) => l ?? []).map((o) => [o.value, o.label]));
      if (!lists.includes(null)) {
        if (written && !known.has(values[0]!)) return null;
        kept = values.filter((v) => known.has(v) || (!written && !single && trusted(v)));
      }
      if (written) labels.push(known.get(values[0]!) ?? values[0]!);
    }
    if (kept.length > 0) filters[key] = { values: kept };
    else delete filters[key];
    parents = kept;
  }
  return { filters, labels };
}
