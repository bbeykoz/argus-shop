import type { Money } from '@argus/types';

/** Satıcı cüzdanı (API `GET /v1/me/wallet`, Faz 5e; sayfa 5g). */
export interface WalletSummary {
  readonly available: Money;
  /** Kapıda ödeme komisyon borcu; sonraki satışlardan mahsup edilir. */
  readonly debt: Money;
  /** Emanetteki (onay bekleyen) siparişlerin satıcı payı. */
  readonly blocked: Money;
  /** İşlenen çekimler. */
  readonly pending: Money;
  readonly minWithdrawal: Money;
  readonly fee: Money;
  readonly payoutReady: boolean;
}

export interface WalletTransaction {
  readonly id: string;
  readonly kind: string;
  readonly amount: Money;
  readonly orderId: string | null;
  /** Hareketin siparişindeki ürün; siparişsiz harekette boş. */
  readonly title: string | null;
  readonly createdAt: string | null;
}

export interface WalletTransactionPage {
  readonly items: readonly WalletTransaction[];
  readonly nextCursor: string | null;
}

export type WithdrawalStatus = 'REVIEW' | 'PENDING' | 'PAID' | 'FAILED' | 'REJECTED';

export interface WithdrawalView {
  readonly id: string;
  readonly amount: Money;
  readonly fee: Money;
  readonly status: WithdrawalStatus;
  readonly createdAt: string;
  readonly paidAt: string | null;
}

/** Aylık komisyon faturası (Faz 8d, ADR-0055). */
export type InvoiceStatus = 'PENDING' | 'ISSUED' | 'FAILED' | 'CANCELLED';

export interface InvoiceSummary {
  readonly id: string;
  readonly number: string;
  /** `YYYY-MM` */
  readonly period: string;
  readonly status: InvoiceStatus;
  readonly net: Money;
  readonly vat: Money;
  readonly gross: Money;
  readonly issuedAt: string | null;
  readonly cancelledAt: string | null;
}

/** `2027-01` → `01.2027` (fatura dönemi gösterimi). */
export function periodText(period: string): string {
  const [year, month] = period.split('-');
  return month && year ? `${month}.${year}` : period;
}

export const TRANSACTION_KINDS = [
  'sale',
  'codCommission',
  'withdrawal',
  'withdrawalReturned',
  'other',
] as const;
export type TransactionKind = (typeof TRANSACTION_KINDS)[number];

/** Defter kaydının türü (`order.approved`, `withdrawal.requested` …) → ekrandaki etiket. */
export function transactionKind(kind: string): TransactionKind {
  if (['order.approved', 'order.autoApproved', 'order.handedOver'].includes(kind)) return 'sale';
  if (kind === 'order.codCollected') return 'codCommission';
  if (kind === 'withdrawal.requested') return 'withdrawal';
  if (kind === 'withdrawal.reversed') return 'withdrawalReturned';
  return 'other';
}

export function withdrawalTone(
  status: WithdrawalStatus,
): 'neutral' | 'trust' | 'accent' | 'primary' {
  if (status === 'PAID') return 'trust';
  if (status === 'FAILED' || status === 'REJECTED') return 'neutral';
  if (status === 'REVIEW') return 'accent';
  return 'primary';
}

/** Çekilebilecek en yüksek tutar: bakiye eksi çekim ücreti (alt sınırın altındaysa sıfır). */
export function maxWithdrawal(wallet: WalletSummary): number {
  const max = wallet.available.amountMinor - wallet.fee.amountMinor;
  return max >= wallet.minWithdrawal.amountMinor ? max : 0;
}
