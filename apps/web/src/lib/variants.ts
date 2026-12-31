/** Mağaza ürününün beden ve renk seçenekleri (ADR-0138). */

export type VariantAxis = 'size' | 'color';

export interface VariantAxisView {
  readonly key: VariantAxis;
  readonly name: string;
  readonly options: readonly { readonly value: string; readonly label: string }[];
}

export interface VariantItem {
  readonly id: string;
  /** Kullanılmayan eksen boş metindir. */
  readonly size: string;
  readonly color: string;
  /** Seçilebilen en çok adet (0: tükendi); `left` yalnızca stok azalınca. */
  readonly max: number;
  readonly left: number | null;
}

export interface ListingVariants {
  readonly axes: readonly VariantAxisView[];
  readonly items: readonly VariantItem[];
}

export type VariantSelection = Partial<Record<VariantAxis, string>>;

/** Tek değerli eksen (ör. yalnızca siyah) baştan seçilidir; beden her zaman alıcının seçimidir. */
export function initialSelection(view: ListingVariants): VariantSelection {
  return Object.fromEntries(
    view.axes.flatMap(({ key, options }) =>
      options.length === 1 ? [[key, options[0]!.value]] : [],
    ),
  );
}

/** Henüz seçilmemiş ilk eksen. */
export const missingAxis = (
  view: ListingVariants,
  selection: VariantSelection,
): VariantAxisView | null => view.axes.find((axis) => !selection[axis.key]) ?? null;

const fits = (view: ListingVariants, item: VariantItem, selection: VariantSelection) =>
  view.axes.every(({ key }) => !selection[key] || item[key] === selection[key]);

/** Bütün eksenler seçilince seçenek; eksikse veya o birleşim satılmıyorsa null. */
export const chosenVariant = (
  view: ListingVariants,
  selection: VariantSelection,
): VariantItem | null =>
  missingAxis(view, selection)
    ? null
    : (view.items.find((item) => fits(view, item, selection)) ?? null);

/** Diğer eksendeki seçimle birlikte bu değer alınabilir mi. */
export const optionInStock = (
  view: ListingVariants,
  selection: VariantSelection,
  axis: VariantAxis,
  value: string,
): boolean =>
  view.items.some((item) => item.max > 0 && fits(view, item, { ...selection, [axis]: value }));

/** Ödeme sayfasına gelen seçenek (`?variant=`): bu ürüne ait ve stokta değilse null. */
export const variantParam = (view: ListingVariants, value: unknown): VariantItem | null =>
  view.items.find((item) => item.id === value && item.max > 0) ?? null;

/** Seçeneğin okunan adı: "M, Siyah". */
export const variantText = (view: ListingVariants, item: VariantItem): string =>
  view.axes
    .flatMap(({ key, options }) =>
      item[key] === ''
        ? []
        : [options.find((option) => option.value === item[key])?.label ?? item[key]],
    )
    .join(', ');

/** Renk düğmesinin dolgusu; katalogda olmayan renkte yok (yalnızca adı yazar). */
const SWATCHES: Readonly<Record<string, string>> = {
  black: '#1b1b1f',
  white: '#ffffff',
  gray: '#8b8d94',
  silver: 'linear-gradient(135deg, #f1f2f4, #a9adb5)',
  red: '#d62839',
  blue: '#2563c9',
  green: '#2e8b57',
  yellow: '#f4c430',
  brown: '#7b4a2d',
  beige: '#e4d3b5',
  other: 'conic-gradient(#d62839, #f4c430, #2e8b57, #2563c9, #d62839)',
};
export const swatch = (color: string): string | null => SWATCHES[color] ?? null;

// --- Satıcının düzenleyicisi --------------------------------------------------------------------

export interface VariantEditorView {
  /** Kategorinin eksenleri; ürün kapsam dışındaysa boş. */
  readonly axes: readonly VariantAxisView[];
  readonly items: readonly {
    readonly id: string;
    readonly size: string;
    readonly color: string;
    readonly stock: number;
  }[];
  readonly maxVariants: number;
  readonly maxStock: number;
}

export interface VariantDraft {
  readonly size: string;
  readonly color: string;
  readonly stock: string;
}

export const draftKey = (values: { readonly size: string; readonly color: string }): string =>
  `${values.size}|${values.color}`;

/** Seçilen beden ve renklerin tablosu, kategorideki sırayla. */
export function variantGrid(
  axes: readonly VariantAxisView[],
  picked: Readonly<Partial<Record<VariantAxis, ReadonlySet<string>>>>,
): { readonly size: string; readonly color: string }[] {
  const values = (key: VariantAxis) => {
    const chosen = axes
      .find((axis) => axis.key === key)
      ?.options.filter((option) => picked[key]?.has(option.value))
      .map((option) => option.value);
    return chosen && chosen.length > 0 ? chosen : [''];
  };
  return values('color')
    .flatMap((color) => values('size').map((size) => ({ size, color })))
    .filter((row) => row.size !== '' || row.color !== '');
}

/**
 * Formdan API'ye: boş bırakılan birleşim satılmaz ve gönderilmez. Sayı olmayan veya sınırı aşan
 * adet varsa null.
 */
export function variantPayload(
  rows: readonly VariantDraft[],
  maxStock: number,
): { readonly size?: string; readonly color?: string; readonly stock: number }[] | null {
  const items = [];
  for (const { size, color, stock } of rows) {
    const raw = stock.trim();
    if (raw === '') continue;
    if (!/^\d{1,7}$/.test(raw) || Number(raw) > maxStock) return null;
    items.push({ ...(size ? { size } : {}), ...(color ? { color } : {}), stock: Number(raw) });
  }
  return items;
}
