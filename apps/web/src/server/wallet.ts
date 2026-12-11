import type {
  InvoiceSummary,
  WalletSummary,
  WalletTransactionPage,
  WithdrawalView,
} from '../lib/wallet';
import { api } from './api';

/** Cüzdan okumaları (Faz 5g). */

const UUID = /^[0-9a-f-]{36}$/;

export async function loadWallet(): Promise<WalletSummary | null> {
  const result = await api<WalletSummary>('/v1/me/wallet');
  return result.ok ? result.data : null;
}

export async function loadWalletTransactions(cursor?: string): Promise<WalletTransactionPage> {
  const query = cursor && UUID.test(cursor) ? `?cursor=${cursor}` : '';
  const result = await api<WalletTransactionPage>(`/v1/me/wallet/transactions${query}`);
  return result.ok ? result.data : { items: [], nextCursor: null };
}

export async function loadWithdrawals(): Promise<readonly WithdrawalView[]> {
  const result = await api<{ items: WithdrawalView[] }>('/v1/me/withdrawals');
  return result.ok ? result.data.items : [];
}

/** DAC7 vergi bilgisi durumu (Faz 8c, ADR-0054); yalnızca AB marketinin bireysel satıcısı. */
export interface TaxInfoView {
  readonly applies: boolean;
  readonly required: boolean;
  readonly completed: boolean;
  readonly needsBirthDate: boolean;
  readonly birthDate: string | null;
  readonly address: {
    readonly line: string;
    readonly city: string;
    readonly postalCode: string;
    readonly country: string;
  } | null;
}

export async function loadTaxInfo(): Promise<TaxInfoView | null> {
  const result = await api<TaxInfoView>('/v1/me/tax-info');
  return result.ok ? result.data : null;
}

/** Satıcının komisyon faturaları (Faz 8d, ADR-0055); ilk sayfa yeterli (ayda bir fatura). */
export async function loadInvoices(): Promise<readonly InvoiceSummary[]> {
  const result = await api<{ items: InvoiceSummary[] }>('/v1/me/invoices');
  return result.ok ? result.data.items : [];
}
