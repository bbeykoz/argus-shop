import { decodeId, type Market } from '@argus/types';
import type { MoneyView } from './moderation';

/** Finans ekranları (API `FinanceController` görünümleri, ADR-0053). */
export const FINANCE_SERIES = [
  'collections',
  'payouts',
  'commission',
  'promotions',
  'subscriptions',
  'refunds',
  'cod',
] as const;
export type FinanceSeries = (typeof FINANCE_SERIES)[number];

export type DailyRow = { readonly day: string } & Readonly<Record<FinanceSeries, number>>;

export interface FinanceOverview {
  readonly range: { readonly from: string; readonly to: string };
  readonly currency: MoneyView['currency'];
  readonly snapshot: {
    readonly escrow: MoneyView;
    readonly sellerAvailable: MoneyView;
    readonly payoutsInProgress: MoneyView;
  };
  readonly totals: Readonly<Record<FinanceSeries, MoneyView>>;
  readonly refundRate: {
    /** Baz puan; dönemde hareket yoksa null. */
    readonly byAmount: number | null;
    readonly byOrders: number | null;
    readonly refundedOrders: number;
    readonly settledOrders: number;
  };
  readonly daily: readonly DailyRow[];
  readonly alerts: {
    readonly withdrawalsInReview: number;
    readonly failedCommands: number;
    readonly failedPayouts: number;
    readonly openReconciliationIssues: number;
  };
}

export const WITHDRAWAL_VIEWS = ['REVIEW', 'PENDING', 'FAILED'] as const;
export type WithdrawalView = (typeof WITHDRAWAL_VIEWS)[number];

export interface WithdrawalItem {
  readonly id: string;
  readonly status: 'REVIEW' | 'PENDING' | 'PAID' | 'FAILED' | 'REJECTED';
  readonly amount: MoneyView;
  readonly fee: MoneyView;
  readonly iban: string | null;
  readonly attempts: number;
  readonly lastError: string | null;
  readonly reviewNote: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly seller: {
    readonly id: string;
    readonly displayName: string | null;
    readonly status: string;
    readonly kycLevel: number;
    readonly accountAgeDays: number;
  };
}

export const COMMAND_VIEWS = ['FAILED', 'RESOLVED'] as const;
export type CommandView = (typeof COMMAND_VIEWS)[number];

export interface CommandItem {
  readonly id: string;
  readonly orderId: string;
  readonly type: 'APPROVE' | 'REFUND';
  readonly status: 'PENDING' | 'DONE' | 'FAILED';
  readonly amount: MoneyView;
  readonly attempts: number;
  readonly lastError: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly resolvedAt: string | null;
  readonly resolutionNote: string | null;
}

export const ISSUE_VIEWS = ['open', 'resolved'] as const;
export type IssueView = (typeof ISSUE_VIEWS)[number];

export interface IssueItem {
  readonly id: string;
  readonly day: string;
  readonly kind: 'MISSING_AT_PROVIDER' | 'MISSING_LOCALLY' | 'AMOUNT_MISMATCH';
  readonly entity: 'charge' | 'refund' | 'approve' | 'payout';
  readonly reference: string;
  readonly expected: MoneyView | null;
  readonly actual: MoneyView | null;
  readonly createdAt: string;
  readonly resolvedAt: string | null;
  readonly resolutionNote: string | null;
}

export interface FinancePage<T> {
  readonly items: readonly T[];
  readonly hasMore: boolean;
}

function oneOf<T extends string>(values: readonly T[], value: unknown): T {
  return values.find((v) => v === value) ?? values[0]!;
}

export const withdrawalView = (value: unknown) => oneOf(WITHDRAWAL_VIEWS, value);
export const commandView = (value: unknown) => oneOf(COMMAND_VIEWS, value);
export const issueView = (value: unknown) => oneOf(ISSUE_VIEWS, value);

/** Bu marketin kaydı mı (`tr_<uuid>`); başka marketin kimliği eyleme gitmez. */
export function isFinanceIdOf(id: string, market: Market): boolean {
  return decodeId(id)?.market === market;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Pano dönemi sorgusu: yalnızca `yyyy-aa-gg` biçimli tarihler; kalan denetim API'de. */
export function rangeQuery(params: Readonly<Record<string, string | string[] | undefined>>) {
  const query = new URLSearchParams();
  for (const key of ['from', 'to'] as const) {
    const value = params[key];
    if (typeof value === 'string' && ISO_DAY.test(value)) query.set(key, value);
  }
  const text = query.toString();
  return text ? `?${text}` : '';
}

/** Baz puan oranı ICU yüzde biçimine (`0,1` = %10). */
export function rateOf(basisPoints: number | null): number | null {
  return basisPoints === null ? null : basisPoints / 10_000;
}

/** Sütun yüksekliği yüzdesi: en büyük değer %100; sıfırdan büyük değer en az %2 görünür. */
export function barHeights(values: readonly number[]): number[] {
  const max = Math.max(0, ...values);
  if (max === 0) return values.map(() => 0);
  return values.map((v) => (v <= 0 ? 0 : Math.max(2, Math.round((v / max) * 100))));
}
