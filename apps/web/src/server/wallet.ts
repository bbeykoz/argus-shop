import type { WalletSummary, WalletTransactionPage, WithdrawalView } from '../lib/wallet';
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
