import type { Money } from '@argus/types';
import { isPeriodValue } from './invoices';

/** Mağaza abonelikleri (FINANCE, Faz 8f, ADR-0057). */
export const STORE_VIEWS = ['active', 'ended', 'sales'] as const;
export type StoreView = (typeof STORE_VIEWS)[number];
export const STORE_PURCHASE_STATUSES = ['PAID', 'PENDING', 'FAILED'] as const;
export type StorePurchaseStatus = (typeof STORE_PURCHASE_STATUSES)[number];
/** Görevli uzatmasının gün sınırları (API ile aynı). */
export const EXTEND_DAYS_MIN = 1;
export const EXTEND_DAYS_MAX = 365;

export interface AdminSubscription {
  readonly id: string;
  readonly plan: string;
  readonly sellerId: string;
  readonly store: { readonly slug: string; readonly name: string } | null;
  readonly startsAt: string;
  readonly endsAt: string;
  readonly active: boolean;
  readonly autoRenew: boolean;
  readonly renewMonths: number;
  readonly renewalFailed: boolean;
  readonly cancelledAt: string | null;
}

export interface SubscriptionPage {
  readonly items: readonly AdminSubscription[];
  readonly hasMore: boolean;
  readonly count: number;
}

export interface AdminStorePurchase {
  readonly id: string;
  readonly plan: string;
  readonly months: number;
  readonly method: 'CARD' | 'WALLET';
  readonly status: StorePurchaseStatus;
  readonly renewal: boolean;
  readonly sellerId: string;
  readonly amount: Money;
  readonly createdAt: string;
  readonly paidAt: string | null;
}

export interface StorePurchasePage {
  readonly items: readonly AdminStorePurchase[];
  readonly hasMore: boolean;
  readonly count: number;
  readonly sum: Money;
}

export interface StoreFilter {
  readonly view: StoreView;
  readonly status?: StorePurchaseStatus;
  readonly period?: string;
}

/** Görünüm ve süzgeç adres satırından; varsayılan etkin abonelikler. */
export function storeFilter(query: Record<string, string | string[] | undefined>): StoreFilter {
  const view = STORE_VIEWS.find((v) => v === query.view) ?? 'active';
  if (view !== 'sales') return { view };
  const status = STORE_PURCHASE_STATUSES.find((s) => s === query.status);
  return {
    view,
    ...(status && status !== 'PAID' ? { status } : {}),
    ...(isPeriodValue(query.period) ? { period: query.period } : {}),
  };
}

/** Sayfa sorgu dizesi (görünüm ve sayfa dahil). */
export function storeQuery(filter: StoreFilter, page: number): string {
  const params = new URLSearchParams();
  if (filter.view !== 'active') params.set('view', filter.view);
  if (filter.status) params.set('status', filter.status);
  if (filter.period) params.set('period', filter.period);
  if (page > 0) params.set('page', String(page));
  const query = params.toString();
  return query ? `?${query}` : '';
}

/** API yolu: abonelikler veya satışlar. */
export function storeApiPath(filter: StoreFilter, page: number): string {
  const params = new URLSearchParams();
  if (filter.view === 'sales') {
    if (filter.status) params.set('status', filter.status);
    if (filter.period) params.set('period', filter.period);
  } else if (filter.view === 'ended') {
    params.set('state', 'ended');
  }
  if (page > 0) params.set('page', String(page));
  const query = params.toString();
  const path = filter.view === 'sales' ? '/stores/purchases' : '/stores/subscriptions';
  return query ? `${path}?${query}` : path;
}

/** Uzatma gün sayısı: tam sayı, sınırlar içinde. */
export function parseExtendDays(
  form: FormData,
): { readonly ok: true; readonly days: number } | { readonly ok: false } {
  const raw = String(form.get('days') ?? '').trim();
  const days = Number(raw);
  return /^\d+$/.test(raw) && days >= EXTEND_DAYS_MIN && days <= EXTEND_DAYS_MAX
    ? { ok: true, days }
    : { ok: false };
}
