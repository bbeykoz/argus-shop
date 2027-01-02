import type { StoresConfig } from '@argus/config';
import type { Currency } from '@argus/types';
import { stockView } from '../stores/store-stock.js';

/** Ürün seçeneklerinin eksenleri (ADR-0138): kategorinin aynı anahtarlı seçmeli alanları. */
export const VARIANT_AXES = ['size', 'color'] as const;
export type VariantAxis = (typeof VARIANT_AXES)[number];

/** Seçeneğin değerleri; kullanılmayan eksen boş metindir. */
export type VariantValues = Readonly<Record<VariantAxis, string>>;

export interface VariantRow extends VariantValues {
  readonly id: string;
  readonly stock: number;
  /** İlanın fiyatına eklenen fark (ADR-0152). */
  readonly extraMinor: bigint;
}

/** Seçeneğin fiyatı: ilanın fiyatı en ucuz seçeneğindir, ötekiler fark ekler (ADR-0152). */
export const variantPrice = (
  priceMinor: bigint,
  variant: Pick<VariantRow, 'extraMinor'> | null | undefined,
): bigint => priceMinor + (variant?.extraMinor ?? 0n);

/** Rengin fotoğrafı: seçilince galeri buna döner, renk düğmesinde küçüğü durur. */
export interface ColorPhoto {
  readonly id: string;
  readonly thumb: string;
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
  price: { readonly amountMinor: bigint; readonly currency: Currency } | null = null,
  photos: ReadonlyMap<string, ColorPhoto> = new Map(),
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
    items: rows.map(({ id, size, color, stock, extraMinor }) => ({
      id,
      size,
      color,
      price: price && {
        amountMinor: Number(variantPrice(price.amountMinor, { extraMinor })),
        currency: price.currency,
      },
      ...stockView(stock, rules),
    })),
    /** Rengin ilk fotoğrafı (ADR-0152); satıcı seçmediyse o renk yoktur. */
    photos: Object.fromEntries(
      rows.flatMap(({ color }) => {
        const photo = color === '' ? undefined : photos.get(color);
        return photo ? [[color, photo] as const] : [];
      }),
    ),
  };
}
export type VariantsView = ReturnType<typeof variantsView>;

export interface VariantInput {
  readonly size?: string | undefined;
  readonly color?: string | undefined;
  readonly stock: number;
  /** Fiyat farkı; yazılmazsa seçenek ilanın fiyatınadır. */
  readonly extraMinor?: number | undefined;
}

export type VariantIssue = { readonly field: string; readonly code: string };

/**
 * Satıcının yazdığı seçenekler: değerler kategoride olmalı, hepsi aynı eksenleri kullanmalı ve
 * yinelenmemeli. En az bir seçenek farksızdır: yoksa ilanda kimsenin alamayacağı bir fiyat yazar.
 */
export function variantIssues(
  items: readonly VariantInput[],
  axes: readonly VariantAxisView[],
  limits: {
    readonly maxVariants: number;
    readonly maxStock: number;
    /** İlanın fiyatıyla birlikte sınırı aşmayan en büyük fark. */
    readonly maxExtraMinor: number;
  },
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
    if ((item.extraMinor ?? 0) > limits.maxExtraMinor) {
      issues.push({ field: `items.${i}.extraMinor`, code: 'too_big' });
    }
  });
  const total = items.reduce((sum, item) => sum + item.stock, 0);
  if (issues.length === 0 && total > limits.maxStock) {
    issues.push({ field: 'items', code: 'too_big' });
  }
  if (issues.length === 0 && items.length > 0 && items.every((item) => item.extraMinor)) {
    issues.push({ field: 'items', code: 'invalid_value' });
  }
  return issues;
}
