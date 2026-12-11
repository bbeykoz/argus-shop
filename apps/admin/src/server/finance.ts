import type { Market } from '@argus/types';
import {
  rangeQuery,
  type CommandItem,
  type CommandView,
  type FinanceOverview,
  type FinancePage,
  type IssueItem,
  type IssueView,
  type WithdrawalItem,
  type WithdrawalView,
} from '../lib/finance';
import { api, type ApiResult } from './api';
import { adminPath } from './moderation';

type Params = Readonly<Record<string, string | string[] | undefined>>;

/** Finans okuma uçları (FINANCE, ADR-0053). */
export function loadOverview(market: Market, params: Params): Promise<ApiResult<FinanceOverview>> {
  return api<FinanceOverview>(adminPath(market, `/finance/overview${rangeQuery(params)}`));
}

export function loadWithdrawals(
  market: Market,
  view: WithdrawalView,
  page: number,
): Promise<ApiResult<FinancePage<WithdrawalItem>>> {
  return api(adminPath(market, `/withdrawals?status=${view}&page=${page}`));
}

export function loadCommands(
  market: Market,
  view: CommandView,
  page: number,
): Promise<ApiResult<FinancePage<CommandItem>>> {
  return api(adminPath(market, `/payment-commands?view=${view}&page=${page}`));
}

export function loadIssues(
  market: Market,
  view: IssueView,
  page: number,
): Promise<ApiResult<FinancePage<IssueItem>>> {
  return api(adminPath(market, `/reconciliation/issues?view=${view}&page=${page}`));
}
