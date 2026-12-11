import type { Market } from '@argus/types';
import type { ReportPage } from '../lib/finance-reports';
import { api, type ApiResult } from './api';
import { adminPath } from './moderation';

/** Finans raporları listesi (FINANCE, ADR-0054). */
export function loadReports(market: Market, page: number): Promise<ApiResult<ReportPage>> {
  return api<ReportPage>(adminPath(market, `/finance-reports?page=${page}`));
}
