import type { ListingStatus } from '@argus/types';
import type { MoneyView } from './listing-api';

/** Excel ile toplu fiyat ve stok güncellemenin API yanıtları (ADR-0151). */

export const PRICE_SCOPES = ['all', 'low'] as const;
export type PriceScope = (typeof PRICE_SCOPES)[number];

export type PriceIssueCode =
  | 'required'
  | 'invalid'
  | 'tooBig'
  | 'duplicate'
  | 'notFound'
  | 'conflict'
  | 'stale'
  | 'noStock'
  | 'noOption'
  | 'closed'
  | 'rejected';

export interface SheetFile {
  readonly name: string;
  /** Excel dosyası, base64. */
  readonly file: string;
}

export interface PriceSheetFile extends SheetFile {
  readonly listings: number;
  /** Kalan ilanların dosyası buradan sonra başlar. */
  readonly next: number | null;
}

export interface PriceSheetProduct {
  readonly line: number;
  readonly listingId: string | null;
  readonly number: number | null;
  readonly code: string;
  readonly title: string;
  readonly status: ListingStatus | null;
  readonly prices: readonly {
    /** Beden ve renk; seçeneksiz üründe ve hepsi aynı değişiyorsa boş. */
    readonly label: string;
    readonly from: MoneyView | null;
    readonly to: MoneyView;
  }[];
  readonly stocks: readonly {
    /** Beden ve renk; seçeneksiz üründe boş. */
    readonly label: string;
    readonly from: number | null;
    readonly to: number;
  }[];
  readonly large: boolean;
  readonly applied: boolean;
  readonly issues: readonly {
    readonly line: number;
    readonly column: string;
    readonly code: PriceIssueCode;
    readonly now?: number | null;
    readonly message?: string;
  }[];
}

export interface PriceSheetResult {
  readonly ignored: readonly string[];
  readonly missing: readonly string[];
  readonly untouched: number;
  readonly updated: number;
  readonly products: readonly PriceSheetProduct[];
  readonly undo: SheetFile | null;
}

/** Fiyattaki değişim, tam yüzde; 1'in altındaki fark da "%1" görünür, sıfır yazılmaz. */
export function pricePercent({
  from,
  to,
}: Pick<PriceSheetProduct['prices'][number], 'from' | 'to'>): number | null {
  if (!from || from.amountMinor <= 0) return null;
  const change = ((to.amountMinor - from.amountMinor) / from.amountMinor) * 100;
  return change === 0 ? null : Math.sign(change) * Math.max(1, Math.round(Math.abs(change)));
}

/** Onayda uygulanacak ürünler; büyük fiyat değişikliği satıcı ayrıca isterse. */
export const changeable = (
  { products }: Pick<PriceSheetResult, 'products'>,
  large: boolean,
): PriceSheetProduct[] =>
  products.filter((product) => product.issues.length === 0 && (large || !product.large));

const weight = (product: PriceSheetProduct) =>
  product.issues.length > 0 ? 0 : product.large ? 1 : 2;

/** Bakılması gerekenler üstte: önce hatalılar, sonra büyük fiyat değişiklikleri. */
export const byAttention = (products: readonly PriceSheetProduct[]): PriceSheetProduct[] =>
  [...products].sort((a, b) => weight(a) - weight(b) || a.line - b.line);
