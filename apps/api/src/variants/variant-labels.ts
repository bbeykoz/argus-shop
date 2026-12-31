import type { Locale, Market } from '@argus/types';
import type { CatalogService } from '../catalog/catalog.service.js';
import { VARIANT_AXES, variantLabel, type VariantRow } from './variant-rules.js';

/** Seçeneklerin okunan adları ("M, Siyah"), kategoriden bağımsız tek sorguda. */
export async function variantLabels(
  catalog: Pick<CatalogService, 'optionLabels'>,
  market: Market,
  locale: Locale,
  rows: readonly VariantRow[],
): Promise<ReadonlyMap<string, string>> {
  if (rows.length === 0) return new Map();
  const wanted = new Map(
    VARIANT_AXES.map((axis) => [axis, rows.map((row) => row[axis]).filter(Boolean)] as const),
  );
  const labels = await catalog.optionLabels(market, locale, wanted);
  return new Map(
    rows.map((row) => [
      row.id,
      variantLabel(row, (axis, value) => labels.get(axis)?.get(value) ?? value),
    ]),
  );
}
