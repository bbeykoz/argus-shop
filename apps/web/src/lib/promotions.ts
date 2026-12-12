import { PROMOTION_KINDS, type PromotionKind } from '@argus/config';
import type { MoneyView } from './listing-api';

/** Öne çıkarma ekranı (API `PromotionsService.options`, Faz 8e). */
export interface PromotionProduct {
  readonly kind: PromotionKind;
  readonly options: readonly { readonly days: number; readonly price: MoneyView }[];
  /** Ürün ilanda sürüyorsa bitişi; yeni süre bunun ardından başlar. */
  readonly activeUntil: string | null;
}

export type PromotionStatus = 'PENDING' | 'PAID' | 'FAILED';
export type PromotionMethod = 'CARD' | 'WALLET' | 'CREDIT';

export interface PromotionPurchaseView {
  readonly id: string;
  readonly listingTitle: string;
  readonly method: PromotionMethod;
  readonly status: PromotionStatus;
  readonly items: readonly {
    readonly kind: PromotionKind;
    readonly days: number;
    readonly price: MoneyView;
  }[];
  readonly amount: MoneyView;
  readonly createdAt: string;
  readonly paidAt: string | null;
}

export interface PromotionOptions {
  readonly listing: { readonly id: string; readonly title: string; readonly status: string };
  readonly purchasable: boolean;
  readonly products: readonly PromotionProduct[];
  readonly maxDaysAhead: number;
  readonly vatRateBps: number;
  readonly wallet: MoneyView;
  /** Mağaza aboneliğinin bu ayki doping kredisi (Faz 8f, ADR-0058); yoksa null. */
  readonly credit: { readonly available: MoneyView; readonly renewsAt: string } | null;
  readonly purchases: readonly PromotionPurchaseView[];
}

export interface PurchaseResult {
  readonly purchase: PromotionPurchaseView;
  /** Kartla ödemede ödeme kuruluşunun sayfası; cüzdanla ödemede yok. */
  readonly redirectUrl: string | null;
}

/** Seçim: ürün → gün. Seçilmeyen ürün yok. */
export type PromotionSelection = Partial<Record<PromotionKind, number>>;

/** Seçimin toplamı (alt birim); seçenekte olmayan süre sayılmaz. */
export function selectionTotal(
  products: readonly PromotionProduct[],
  selection: PromotionSelection,
): number {
  let total = 0;
  for (const product of products) {
    const days = selection[product.kind];
    if (days === undefined) continue;
    total += product.options.find((o) => o.days === days)?.price.amountMinor ?? 0;
  }
  return total;
}

/** Form alanlarından seçim: `p_<ÜRÜN>` işaretliyse `d_<ÜRÜN>` gün sayısı. */
export function selectionFromForm(form: FormData): { kind: PromotionKind; days: number }[] {
  return PROMOTION_KINDS.flatMap((kind) => {
    if (form.get(`p_${kind}`) !== 'on') return [];
    const days = Number(form.get(`d_${kind}`));
    return Number.isInteger(days) && days > 0 ? [{ kind, days }] : [];
  });
}

export const isPromotionMethod = (value: unknown): value is PromotionMethod =>
  value === 'CARD' || value === 'WALLET' || value === 'CREDIT';
