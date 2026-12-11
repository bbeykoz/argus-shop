import type { Money } from '@argus/types';
import { isPeriodValue } from './invoices';

/** Doping ve vitrin satışları (FINANCE, Faz 8e, ADR-0056). */
export const PROMOTION_STATUSES = ['PAID', 'PENDING', 'FAILED'] as const;
export type PromotionStatus = (typeof PROMOTION_STATUSES)[number];
export const PROMOTION_KIND_KEYS = ['SHOWCASE', 'TOP', 'URGENT', 'BOLD', 'FRAME'] as const;
export type PromotionKindKey = (typeof PROMOTION_KIND_KEYS)[number];

export interface AdminPromotion {
  readonly id: string;
  readonly listingTitle: string;
  readonly listingId: string;
  readonly sellerId: string;
  readonly method: 'CARD' | 'WALLET';
  readonly status: PromotionStatus;
  readonly items: readonly { readonly kind: PromotionKindKey; readonly days: number }[];
  readonly amount: Money;
  readonly createdAt: string;
  readonly paidAt: string | null;
}

export interface PromotionPage {
  readonly items: readonly AdminPromotion[];
  readonly hasMore: boolean;
  readonly count: number;
  readonly sum: Money;
}

/** Liste filtresi adres satırından; durum yoksa ödenmişler (API varsayılanı). */
export function promotionFilter(query: Record<string, string | string[] | undefined>): {
  readonly status?: PromotionStatus;
  readonly period?: string;
} {
  const status = PROMOTION_STATUSES.find((s) => s === query.status);
  return {
    ...(status && status !== 'PAID' ? { status } : {}),
    ...(isPeriodValue(query.period) ? { period: query.period } : {}),
  };
}

/** API ve sayfa sorgu dizesi (sayfa dahil). */
export function promotionQuery(filter: ReturnType<typeof promotionFilter>, page: number): string {
  const params = new URLSearchParams();
  if (filter.status) params.set('status', filter.status);
  if (filter.period) params.set('period', filter.period);
  if (page > 0) params.set('page', String(page));
  const query = params.toString();
  return query ? `?${query}` : '';
}
