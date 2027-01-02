import { foldForComparison } from '@argus/i18n';
import type { Currency, Locale } from '@argus/types';
import { EDITABLE, normalizeLine, type ListingStatus } from '../listings/listing-rules.js';
import { STOCK_OPEN } from '../stores/store-stock.js';
import { mapHeader, priceOf, text, wholeNumber } from './bulk-rows.js';
import type { Cell, TableRow } from './table-reader.js';

/**
 * Toplu fiyat ve stok dosyası (ADR-0151): ilanın güncel değerleri dolu, `new…` sütunları boş iner.
 * Satıcı yalnızca değişecek satırı doldurur; boş hücre "olduğu gibi kalsın" demektir.
 */
export const PRICE_COLUMNS = [
  'number',
  'code',
  'title',
  'size',
  'color',
  'currentPrice',
  'newPrice',
  'currentStock',
  'newStock',
  'status',
] as const;
export type PriceColumn = (typeof PRICE_COLUMNS)[number];

export type PriceIssueCode =
  | 'required'
  | 'invalid'
  | 'tooBig'
  | 'duplicate'
  | 'notFound'
  /** Aynı ürüne ya da aynı seçeneğe iki farklı fiyat yazılmış. */
  | 'conflict'
  /** Dosya indikten sonra stok değişti (satış, iade, elle düzenleme). */
  | 'stale'
  /** Bu ilana adet girilmez. */
  | 'noStock'
  /** Üründe böyle bir beden veya renk yok. */
  | 'noOption'
  /** İlanın durumu değişikliğe kapalı. */
  | 'closed'
  /** İlanın kendi kuralı reddetti; nedeni `message` ile gelir. */
  | 'rejected';

export interface PriceIssue {
  readonly line: number;
  readonly column: PriceColumn;
  readonly code: PriceIssueCode;
  /** `stale` için şu anki adet. */
  readonly now?: number | null;
  readonly message?: string;
}

/** Dosyada bir şey yazılmış satır. */
export interface PriceRow {
  readonly line: number;
  readonly number: number | null;
  readonly code: string;
  readonly title: string;
  readonly size: string;
  readonly color: string;
  readonly newPrice: Cell;
  readonly currentStock: Cell;
  readonly newStock: Cell;
}

export interface PriceRows {
  readonly rows: readonly PriceRow[];
  /** İki yeni sütunu da boş satır sayısı. */
  readonly untouched: number;
  readonly ignored: readonly string[];
  readonly missing: readonly PriceColumn[];
}

/** PostgreSQL `integer`: daha büyük ilan numarası yoktur. */
const MAX_NUMBER = 2_147_483_647;

export function readPriceRows(
  table: readonly TableRow[],
  names: Readonly<Record<PriceColumn, readonly string[]>>,
  locale: Locale,
): PriceRows {
  const [header, ...body] = table;
  const { at, ignored } = header
    ? mapHeader(
        header,
        PRICE_COLUMNS.map((column) => [column, names[column]] as const),
      )
    : { at: new Map<string, number>(), ignored: [] };
  const missing: PriceColumn[] = [];
  if (!at.has('number') && !at.has('code')) missing.push('number');
  if (!at.has('newPrice') && !at.has('newStock')) missing.push('newPrice', 'newStock');
  // Eski adet yoksa aradaki satış fark edilmez ve olmayan ürün satılır.
  if (at.has('newStock') && !at.has('currentStock')) missing.push('currentStock');
  if (missing.length > 0) return { rows: [], untouched: 0, ignored, missing };

  const rows: PriceRow[] = [];
  let untouched = 0;
  for (const { line, cells } of body) {
    const cell = (column: PriceColumn): Cell => {
      const index = at.get(column);
      return index === undefined ? '' : (cells[index] ?? '');
    };
    const newPrice = cell('newPrice');
    const newStock = cell('newStock');
    if (newPrice === '' && newStock === '') {
      untouched += 1;
      continue;
    }
    const number = cell('number') === '' ? null : wholeNumber(cell('number'), locale);
    rows.push({
      line,
      number: number !== null && number <= MAX_NUMBER ? number : null,
      code: normalizeLine(text(cell('code'))).toUpperCase(),
      title: normalizeLine(text(cell('title'))).slice(0, 100),
      size: text(cell('size')),
      color: text(cell('color')),
      newPrice,
      currentStock: cell('currentStock'),
      newStock,
    });
  }
  return { rows, untouched, ignored, missing };
}

export interface SheetVariant {
  readonly id: string;
  readonly stock: number;
  /** İlanın fiyatına eklenen fark (ADR-0152). */
  readonly extraMinor: number;
  /** İlk değer satıcının dilindeki ad; ardından kabul edilen öteki yazımlar. Eksen yoksa `['']`. */
  readonly size: readonly string[];
  readonly color: readonly string[];
}

export interface SheetListing {
  readonly id: string;
  readonly number: number;
  readonly code: string | null;
  readonly title: string;
  readonly status: ListingStatus;
  readonly priceMinor: number | null;
  readonly stock: number | null;
  /** Girilebilecek en çok adet; stok girilmeyen ilanda `null`. */
  readonly maxStock: number | null;
  /** Yayın süresi geçti: stokla yeniden açılsa da yayına dönmez. */
  readonly expired: boolean;
  readonly variants: readonly SheetVariant[];
}

/** Bir seçeneğin ya da seçeneksiz ürünün (`variantId: null`) eski ve yeni değeri. */
export interface ValueChange {
  readonly variantId: string | null;
  readonly label: string;
  readonly from: number | null;
  readonly to: number;
}

export interface Pricing {
  readonly priceMinor: number;
  readonly extras: ReadonlyMap<string, number>;
}

export interface PlannedChange {
  readonly line: number;
  readonly listing: SheetListing | null;
  readonly number: number | null;
  readonly code: string;
  readonly title: string;
  readonly prices: readonly ValueChange[];
  /** `prices` uygulanınca ilanın fiyatı ve seçeneklerin farkı; fiyat değişmiyorsa `null`. */
  readonly pricing: Pricing | null;
  readonly stocks: readonly ValueChange[];
  /** Fiyat alışılmadık kadar değişiyor: satıcı ayrıca onaylar. */
  readonly large: boolean;
  readonly issues: readonly PriceIssue[];
}

export interface PlanContext {
  readonly currency: Currency;
  readonly locale: Locale;
  readonly maxPriceMinor: number;
  readonly warnPercent: number;
}

const same = (names: readonly string[], value: string): boolean => {
  const folded = foldForComparison(value);
  return names.some((name) => name === value || foldForComparison(name) === folded);
};

export const variantName = ({ size, color }: Pick<SheetVariant, 'size' | 'color'>): string =>
  [size[0], color[0]].filter(Boolean).join(', ');

/** Dosyanın satırlarını ilanlarla eşleştirir: neyin neye döneceği ve uygulanamayan satırlar. */
export function planChanges(
  rows: readonly PriceRow[],
  listings: readonly SheetListing[],
  context: PlanContext,
): PlannedChange[] {
  const byNumber = new Map(listings.map((listing) => [listing.number, listing]));
  const byCode = new Map(
    listings.flatMap((listing) => (listing.code ? [[listing.code, listing] as const] : [])),
  );
  const groups = new Map<string, { listing: SheetListing | null; rows: PriceRow[] }>();
  for (const row of rows) {
    const listing =
      (row.number === null ? undefined : byNumber.get(row.number)) ??
      (row.code === '' ? undefined : byCode.get(row.code)) ??
      null;
    const key = listing?.id ?? `\n${row.line}`;
    const group = groups.get(key);
    if (group) group.rows.push(row);
    else groups.set(key, { listing, rows: [row] });
  }
  return [...groups.values()].flatMap((group) => {
    const change = group.listing
      ? planListing(group.listing, group.rows, context)
      : notFound(group.rows[0]!);
    // Yazılan değer zaten geçerliyse değişiklik yoktur (dosya ikinci kez yüklenmiş olabilir).
    return change.prices.length + change.stocks.length + change.issues.length > 0 ? [change] : [];
  });
}

const notFound = (row: PriceRow): PlannedChange => ({
  line: row.line,
  listing: null,
  number: row.number,
  code: row.code,
  title: row.title,
  prices: [],
  pricing: null,
  stocks: [],
  large: false,
  issues: [{ line: row.line, column: 'number', code: 'notFound' }],
});

type Flag = (row: PriceRow, column: PriceColumn, code: PriceIssueCode, now?: number | null) => void;

function planListing(
  listing: SheetListing,
  rows: readonly PriceRow[],
  context: PlanContext,
): PlannedChange {
  const issues: PriceIssue[] = [];
  const flag: Flag = (row, column, code, now) => {
    // Satırın hem fiyatı hem adedi doluysa bulunamayan beden bir kez söylenir.
    if (issues.some((i) => i.line === row.line && i.column === column && i.code === code)) return;
    issues.push({ line: row.line, column, code, ...(now === undefined ? {} : { now }) });
  };
  const stocks = planStocks(listing, rows, context.locale, flag);
  const reopens =
    listing.status === 'SOLD' && !listing.expired && stocks.some((change) => change.to > 0);
  const { prices, pricing } = planPrices(listing, rows, context, reopens, flag);
  return {
    line: rows[0]!.line,
    listing,
    number: listing.number,
    code: listing.code ?? '',
    title: listing.title,
    prices,
    pricing,
    stocks,
    large: prices.some(
      ({ from, to }) =>
        from !== null && from > 0 && Math.abs(to - from) * 100 >= from * context.warnPercent,
    ),
    issues,
  };
}

/** Satırın seçeneği; seçeneksiz üründe `null`, üründe öyle bir beden veya renk yoksa `undefined`. */
const variantOf = (listing: SheetListing, row: PriceRow): SheetVariant | null | undefined =>
  listing.variants.length === 0
    ? null
    : listing.variants.find((item) => same(item.size, row.size) && same(item.color, row.color));

/** Ürünün ya da seçeneğinin geçerli fiyatı. */
export const priceNow = (listing: SheetListing, variant: SheetVariant | null): number | null =>
  listing.priceMinor === null ? null : listing.priceMinor + (variant?.extraMinor ?? 0);

/**
 * Satır kendi seçeneğinin fiyatını değiştirir; bedeni ve rengi boş satır ürünün bütün seçeneklerinin.
 * İlanın yeni fiyatı en ucuz seçeneğinki olur, ötekiler aradaki farkı taşır (ADR-0152).
 */
function planPrices(
  listing: SheetListing,
  rows: readonly PriceRow[],
  context: PlanContext,
  reopens: boolean,
  flag: Flag,
): Pick<PlannedChange, 'prices' | 'pricing'> {
  const wanted = new Map<string | null, number>();
  const closed = !EDITABLE.includes(listing.status) && !reopens;
  for (const row of rows) {
    if (row.newPrice === '') continue;
    const value = priceOf(row.newPrice, context.currency, context.locale);
    if (value === null || value <= 0) {
      flag(row, 'newPrice', 'invalid');
      continue;
    }
    if (value > context.maxPriceMinor) {
      flag(row, 'newPrice', 'tooBig');
      continue;
    }
    const whole = listing.variants.length > 0 && row.size === '' && row.color === '';
    const variant = variantOf(listing, row);
    const targets = whole ? listing.variants : variant === undefined ? [] : [variant];
    if (targets.length === 0) flag(row, 'size', 'noOption');
    for (const target of targets) {
      const key = target?.id ?? null;
      const before = wanted.get(key);
      if (before !== undefined && before !== value) flag(row, 'newPrice', 'conflict');
      else if (value !== priceNow(listing, target) && closed) flag(row, 'newPrice', 'closed');
      else wanted.set(key, value);
    }
  }
  const options = listing.variants.length > 0 ? listing.variants : [null];
  const next = options.map((variant) => {
    const from = priceNow(listing, variant);
    return { variant, from, to: wanted.get(variant?.id ?? null) ?? from };
  });
  const prices = next.flatMap(({ variant, from, to }): ValueChange[] =>
    to === null || to === from
      ? []
      : [
          {
            variantId: variant?.id ?? null,
            label: variant ? variantName(variant) : '',
            from,
            to,
          },
        ],
  );
  if (prices.length === 0) return { prices, pricing: null };
  // Fiyatı hiç girilmemiş üründe bir beden fiyatlanıp öteki açıkta kalamaz.
  const all = next.flatMap(({ to }) => to ?? []);
  if (all.length < next.length) {
    flag(rows[0]!, 'newPrice', 'required');
    return { prices, pricing: null };
  }
  const priceMinor = Math.min(...all);
  return {
    prices,
    pricing: {
      priceMinor,
      extras: new Map(
        next.flatMap(({ variant, to }) =>
          variant ? [[variant.id, to! - priceMinor] as const] : [],
        ),
      ),
    },
  };
}

function planStocks(
  listing: SheetListing,
  rows: readonly PriceRow[],
  locale: Locale,
  flag: Flag,
): ValueChange[] {
  const changes: ValueChange[] = [];
  const seen = new Set<string | null>();
  for (const row of rows) {
    if (row.newStock === '') continue;
    const to = wholeNumber(row.newStock, locale);
    if (to === null) {
      flag(row, 'newStock', 'invalid');
      continue;
    }
    if (listing.maxStock === null) {
      flag(row, 'newStock', 'noStock');
      continue;
    }
    const variant = variantOf(listing, row);
    if (variant === undefined) {
      flag(row, 'size', 'noOption');
      continue;
    }
    const target = variant?.id ?? null;
    if (seen.has(target)) {
      flag(row, 'newStock', 'duplicate');
      continue;
    }
    seen.add(target);
    const from = variant ? variant.stock : listing.stock;
    if (to === from) continue;
    const known = row.currentStock === '' ? null : wholeNumber(row.currentStock, locale);
    if (row.currentStock === '' && from !== null) flag(row, 'currentStock', 'required');
    else if (known !== from) flag(row, 'newStock', 'stale', from);
    else if (!STOCK_OPEN.includes(listing.status)) flag(row, 'newStock', 'closed');
    else if (to > listing.maxStock) flag(row, 'newStock', 'tooBig');
    else changes.push({ variantId: target, label: variant ? variantName(variant) : '', from, to });
  }
  if (listing.variants.length > 0 && listing.maxStock !== null) {
    const next = new Map(changes.map((change) => [change.variantId, change.to]));
    const total = listing.variants.reduce((sum, v) => sum + (next.get(v.id) ?? v.stock), 0);
    if (changes.length > 0 && total > listing.maxStock) flag(rows[0]!, 'newStock', 'tooBig');
  }
  return changes;
}
