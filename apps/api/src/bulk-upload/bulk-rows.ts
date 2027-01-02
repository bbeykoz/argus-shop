import { foldForComparison, parseAmountInput, parseNumberInput } from '@argus/i18n';
import type { AttributeType, Currency, Locale } from '@argus/types';
import {
  DESCRIPTION_MAX,
  DESCRIPTION_MIN,
  normalizeLine,
  normalizeText,
  TITLE_MAX,
  TITLE_MIN,
} from '../listings/listing-rules.js';
import { VARIANT_AXES, variantKey, type VariantInput } from '../variants/variant-rules.js';
import type { Cell, TableRow } from './table-reader.js';

/** Dosyanın sabit sütunları; ardından kategorinin alanları gelir. */
export const FIXED_COLUMNS = ['code', 'title', 'description', 'price', 'stock'] as const;
export type FixedColumn = (typeof FIXED_COLUMNS)[number];
/** Ürün kodu: fotoğraf adları bununla eşleşir. */
export const CODE_MAX = 60;

export interface BulkAttribute {
  readonly key: string;
  readonly type: AttributeType;
  readonly required: boolean;
  /** Üç dildeki adları: satıcı şablonu bir dilde indirip sitenin başka dilinde yükleyebilir. */
  readonly names: readonly string[];
  readonly options: readonly { readonly value: string; readonly labels: readonly string[] }[];
}

export type BulkIssueCode =
  'required' | 'invalid' | 'tooShort' | 'tooLong' | 'tooBig' | 'duplicate';

export interface BulkIssue {
  readonly line: number;
  /** Sabit sütun ya da `attributes.<anahtar>`. */
  readonly column: string;
  readonly code: BulkIssueCode;
}

export interface BulkProduct {
  readonly code: string;
  readonly line: number;
  readonly title: string;
  readonly description: string;
  readonly priceMinor: number | null;
  /** Seçenekli üründe seçeneklerin toplamı. */
  readonly stock: number | null;
  readonly attributes: Readonly<Record<string, unknown>>;
  readonly variants: readonly VariantInput[];
  readonly issues: readonly BulkIssue[];
}

export interface BulkContext {
  readonly attributes: readonly BulkAttribute[];
  /** Sabit sütunların üç dildeki adları. */
  readonly names: Readonly<Record<FixedColumn, readonly string[]>>;
  readonly currency: Currency;
  readonly locale: Locale;
  readonly maxPriceMinor: number;
  readonly maxStock: number;
  readonly maxVariants: number;
}

export interface BulkSheet {
  readonly products: readonly BulkProduct[];
  /** Tanınmayan başlıklar: okunmaz, satıcıya söylenir. */
  readonly ignored: readonly string[];
  /** Dosyada olmayan zorunlu sütunlar (`BulkIssue.column` biçiminde). */
  readonly missing: readonly string[];
}

const attributeColumn = (key: string) => `attributes.${key}`;
export const text = (cell: Cell | undefined): string => String(cell ?? '').trim();
const YES = new Set(['1', 'TRUE', 'X', 'EVET', 'VAR', 'DA', 'YES']);
const NO = new Set(['0', 'FALSE', 'HAYIR', 'YOK', 'NE', 'NO']);

/** Başlık satırı: hangi sütun hangi alan. Zorunlu işareti (`*`) ve alfabe farkı önemsizdir. */
export function mapHeader(
  header: TableRow,
  columns: readonly (readonly [column: string, names: readonly string[]])[],
) {
  const known = new Map<string, string>();
  for (const [column, names] of columns) {
    for (const name of [column.replace(/^attributes\./, ''), ...names]) {
      const folded = foldForComparison(name);
      if (folded && !known.has(folded)) known.set(folded, column);
    }
  }
  const at = new Map<string, number>();
  const ignored: string[] = [];
  header.cells.forEach((cell, index) => {
    if (cell === '') return;
    const column = known.get(foldForComparison(text(cell)));
    if (column === undefined || at.has(column)) ignored.push(text(cell).slice(0, 60));
    else at.set(column, index);
  });
  return { at, ignored };
}

/** Kategori alanının hücresi; anlaşılmayan değerde `undefined`. */
function attributeValue(attribute: BulkAttribute, cell: Cell, locale: Locale): unknown {
  const raw = text(cell);
  const option = (label: string) => {
    const folded = foldForComparison(label);
    return attribute.options.find(
      ({ value, labels }) =>
        value === label || labels.some((name) => foldForComparison(name) === folded),
    )?.value;
  };
  switch (attribute.type) {
    case 'SELECT':
      return option(raw);
    case 'MULTISELECT': {
      const values = raw
        .split(/[,;]/)
        .map((part) => part.trim())
        .filter(Boolean)
        .map(option);
      return values.includes(undefined) ? undefined : [...new Set(values)];
    }
    case 'NUMBER':
      return typeof cell === 'number' ? cell : (parseNumberInput(raw, locale) ?? undefined);
    case 'BOOLEAN': {
      const folded = foldForComparison(raw);
      return YES.has(folded) ? true : NO.has(folded) ? false : undefined;
    }
    default:
      return raw;
  }
}

/** Fiyat en küçük birimde: Excel'in sayısı olduğu gibi, metin dilin yazımıyla okunur. */
export function priceOf(cell: Cell, currency: Currency, locale: Locale): number | null {
  if (typeof cell !== 'number') return parseAmountInput(cell, currency, locale);
  const minor = Math.round(cell * 100);
  // Kuruştan küçük kesir yanlış sütun ya da formül kalıntısıdır.
  return Math.abs(cell * 100 - minor) < 1e-6 && Number.isSafeInteger(minor) ? minor : null;
}

export const wholeNumber = (cell: Cell, locale: Locale): number | null => {
  const value = typeof cell === 'number' ? cell : parseNumberInput(cell, locale);
  return value !== null && Number.isSafeInteger(value) && value >= 0 ? value : null;
};

/**
 * Tablonun ürünleri. Aynı ürün kodunun satırları tek ürünün beden ve renkleridir: ad, açıklama ve
 * fiyat ilk satırdan okunur, sonrakilerde boş bırakılabilir. Kategori alanlarının zorunluluğu ve
 * sınırları ayrıca şemayla denetlenir; burada yalnızca anlaşılmayan değerler işaretlenir.
 */
export function readProducts(rows: readonly TableRow[], context: BulkContext): BulkSheet {
  const [header, ...body] = rows;
  if (!header) return { products: [], ignored: [], missing: [...FIXED_COLUMNS] };
  const { at, ignored } = mapHeader(header, [
    ...FIXED_COLUMNS.map((column) => [column, context.names[column]] as const),
    ...context.attributes.map(({ key, names }) => [attributeColumn(key), names] as const),
  ]);
  const missing = [
    ...FIXED_COLUMNS.filter((column) => !at.has(column)),
    ...context.attributes
      .filter(({ key, required }) => required && !at.has(attributeColumn(key)))
      .map(({ key }) => attributeColumn(key)),
  ];
  const cellOf = (row: TableRow, column: string): Cell => {
    const index = at.get(column);
    return index === undefined ? '' : (row.cells[index] ?? '');
  };

  const groups = new Map<string, TableRow[]>();
  for (const row of body) {
    const code = normalizeLine(text(cellOf(row, 'code')));
    // Kodsuz satır tek başına durur ve hatasıyla gösterilir.
    const key = code === '' ? `\n${row.line}` : code.toUpperCase();
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return {
    products:
      missing.length > 0 ? [] : [...groups.values()].map((g) => product(g, cellOf, context)),
    ignored,
    missing,
  };
}

function product(
  rows: readonly TableRow[],
  cellOf: (row: TableRow, column: string) => Cell,
  context: BulkContext,
): BulkProduct {
  const first = rows[0]!;
  const issues: BulkIssue[] = [];
  const flag = (line: number, column: string, code: BulkIssueCode) =>
    issues.push({ line, column, code });
  const checkText = (column: FixedColumn, value: string, min: number, max: number) => {
    if (value === '') flag(first.line, column, 'required');
    else if (value.length < min) flag(first.line, column, 'tooShort');
    else if (value.length > max) flag(first.line, column, 'tooLong');
    return value.slice(0, max);
  };
  const code = checkText(
    'code',
    normalizeLine(text(cellOf(first, 'code'))).toUpperCase(),
    1,
    CODE_MAX,
  );
  const title = checkText(
    'title',
    normalizeLine(text(cellOf(first, 'title'))),
    TITLE_MIN,
    TITLE_MAX,
  );
  const description = checkText(
    'description',
    normalizeText(text(cellOf(first, 'description'))),
    DESCRIPTION_MIN,
    DESCRIPTION_MAX,
  );

  const priceCell = cellOf(first, 'price');
  const priceMinor = priceCell === '' ? null : priceOf(priceCell, context.currency, context.locale);
  if (priceCell === '') flag(first.line, 'price', 'required');
  else if (priceMinor === null || priceMinor <= 0) flag(first.line, 'price', 'invalid');
  else if (priceMinor > context.maxPriceMinor) flag(first.line, 'price', 'tooBig');

  const attributes: Record<string, unknown> = {};
  for (const attribute of context.attributes) {
    const column = attributeColumn(attribute.key);
    const cell = cellOf(first, column);
    if (cell === '') continue;
    const value = attributeValue(attribute, cell, context.locale);
    if (value === undefined) flag(first.line, column, 'invalid');
    else attributes[attribute.key] = value;
  }

  const stockOf = (row: TableRow): number => {
    const cell = cellOf(row, 'stock');
    const stock = cell === '' ? null : wholeNumber(cell, context.locale);
    if (cell === '') flag(row.line, 'stock', 'required');
    else if (stock === null) flag(row.line, 'stock', 'invalid');
    else if (stock > context.maxStock) flag(row.line, 'stock', 'tooBig');
    return stock ?? 0;
  };
  const variants = rows.length > 1 ? readVariants(rows, cellOf, context, stockOf, flag) : [];
  const stock =
    variants.length > 0
      ? variants.reduce((sum, item) => sum + item.stock, 0)
      : rows.length > 1
        ? null
        : stockOf(first);
  if (stock !== null && variants.length > 0 && stock > context.maxStock) {
    flag(first.line, 'stock', 'tooBig');
  }
  return {
    code,
    line: first.line,
    title,
    description,
    priceMinor,
    stock,
    attributes,
    variants,
    issues,
  };
}

/** Aynı kodun satırları: hepsi aynı eksenleri doldurmalı ve birbirinden farklı olmalı. */
function readVariants(
  rows: readonly TableRow[],
  cellOf: (row: TableRow, column: string) => Cell,
  context: BulkContext,
  stockOf: (row: TableRow) => number,
  flag: (line: number, column: string, code: BulkIssueCode) => void,
): VariantInput[] {
  const first = rows[0]!;
  const axes = VARIANT_AXES.filter((axis) => {
    const attribute = context.attributes.find((a) => a.key === axis && a.type === 'SELECT');
    return attribute !== undefined && cellOf(first, attributeColumn(axis)) !== '';
  });
  if (axes.length === 0) {
    // Beden ve renk yoksa ikinci satır aynı kodla yazılmış başka bir üründür.
    for (const row of rows.slice(1)) flag(row.line, 'code', 'duplicate');
    return [];
  }
  if (rows.length > context.maxVariants) flag(first.line, 'code', 'tooBig');
  const seen = new Set<string>();
  return rows.map((row) => {
    const values: { size?: string; color?: string } = {};
    let complete = true;
    for (const axis of axes) {
      const column = attributeColumn(axis);
      const cell = cellOf(row, column);
      const attribute = context.attributes.find((a) => a.key === axis)!;
      const value = cell === '' ? undefined : attributeValue(attribute, cell, context.locale);
      if (typeof value === 'string') {
        values[axis] = value;
        continue;
      }
      complete = false;
      // İlk satırın hatası kategori alanlarıyla birlikte zaten yazıldı.
      if (row !== first) flag(row.line, column, cell === '' ? 'required' : 'invalid');
    }
    const key = variantKey({ size: values.size ?? '', color: values.color ?? '' });
    if (complete && seen.has(key)) flag(row.line, 'code', 'duplicate');
    seen.add(key);
    return { ...values, stock: stockOf(row) };
  });
}
