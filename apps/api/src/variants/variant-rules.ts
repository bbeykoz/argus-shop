import type { StoresConfig } from '@argus/config';
import { stockView } from '../stores/store-stock.js';

/** Ürün seçeneklerinin eksenleri (ADR-0138): kategorinin aynı anahtarlı seçmeli alanları. */
export const VARIANT_AXES = ['size', 'color'] as const;
export type VariantAxis = (typeof VARIANT_AXES)[number];

/** Seçeneğin değerleri; kullanılmayan eksen boş metindir. */
export type VariantValues = Readonly<Record<VariantAxis, string>>;

export interface VariantRow extends VariantValues {
  readonly id: string;
  readonly stock: number;
}

/** Eksenin adı ve kategorideki bütün seçenekleri, dile göre. */
export interface VariantAxisView {
  readonly key: VariantAxis;
  readonly name: string;
  readonly options: readonly { readonly value: string; readonly label: string }[];
}

export const variantKey = (values: VariantValues): string => `${values.size}|${values.color}`;

/** Seçeneğin okunan adı: "M, Siyah". `label` bir eksenin değerinin etiketidir. */
export function variantLabel(
  values: VariantValues,
  label: (axis: VariantAxis, value: string) => string,
): string {
  return VARIANT_AXES.filter((axis) => values[axis] !== '')
    .map((axis) => label(axis, values[axis]))
    .join(', ');
}

/** Sipariş anındaki başlık seçeneği de taşır: her ekran ve bildirim neyin satıldığını gösterir. */
export const titleWithVariant = (title: string, label: string): string =>
  label === '' ? title : `${title} (${label})`.slice(0, 300);

/**
 * İlan sayfasının seçicisi: yalnızca bu üründe geçen değerler, kategorideki sıralarıyla. Bol
 * stoğun sayısı herkese gösterilmez (`left` yalnızca azaldıysa).
 */
export function variantsView(
  rows: readonly VariantRow[],
  axes: readonly VariantAxisView[],
  rules: StoresConfig['stock'],
) {
  return {
    axes: axes.flatMap((axis) => {
      const used = new Set(rows.map((row) => row[axis.key]).filter(Boolean));
      if (used.size === 0) return [];
      const known = axis.options.filter((option) => used.has(option.value));
      // Kategoriden kaldırılan seçeneğin adı kalmaz; değeri gösterilir.
      const gone = [...used].filter((value) => !known.some((option) => option.value === value));
      return [{ ...axis, options: [...known, ...gone.map((value) => ({ value, label: value }))] }];
    }),
    items: rows.map(({ id, size, color, stock }) => ({
      id,
      size,
      color,
      ...stockView(stock, rules),
    })),
  };
}
export type VariantsView = ReturnType<typeof variantsView>;

export interface VariantInput {
  readonly size?: string | undefined;
  readonly color?: string | undefined;
  readonly stock: number;
}

export type VariantIssue = { readonly field: string; readonly code: string };

/**
 * Satıcının yazdığı seçenekler: değerler kategoride olmalı, hepsi aynı eksenleri kullanmalı ve
 * yinelenmemeli.
 */
export function variantIssues(
  items: readonly VariantInput[],
  axes: readonly VariantAxisView[],
  limits: { readonly maxVariants: number; readonly maxStock: number },
): VariantIssue[] {
  if (items.length > limits.maxVariants) return [{ field: 'items', code: 'too_big' }];
  const issues: VariantIssue[] = [];
  const shape = (item: VariantInput) => VARIANT_AXES.map((axis) => Boolean(item[axis])).join();
  const seen = new Set<string>();
  items.forEach((item, i) => {
    const values = { size: item.size ?? '', color: item.color ?? '' };
    if (!values.size && !values.color) {
      issues.push({ field: `items.${i}`, code: 'invalid_type' });
      return;
    }
    for (const axis of VARIANT_AXES) {
      if (values[axis] === '') continue;
      const options = axes.find((a) => a.key === axis)?.options ?? [];
      if (!options.some((option) => option.value === values[axis])) {
        issues.push({ field: `items.${i}.${axis}`, code: 'invalid_value' });
      }
    }
    if (shape(item) !== shape(items[0]!) || seen.has(variantKey(values))) {
      issues.push({ field: `items.${i}`, code: 'invalid_value' });
    }
    seen.add(variantKey(values));
    if (item.stock > limits.maxStock) issues.push({ field: `items.${i}.stock`, code: 'too_big' });
  });
  const total = items.reduce((sum, item) => sum + item.stock, 0);
  if (issues.length === 0 && total > limits.maxStock) {
    issues.push({ field: 'items', code: 'too_big' });
  }
  return issues;
}
