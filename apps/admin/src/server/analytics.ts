import type { Market } from '@argus/types';
import { analyticsQuery, type AnalyticsOverview } from '../lib/analytics';
import { api, type ApiResult } from './api';
import { adminPath } from './moderation';

type Params = Readonly<Record<string, string | string[] | undefined>>;

/** Analitik panosu (FINANCE, ADMIN; ADR-0063). */
export function loadAnalytics(
  market: Market,
  params: Params,
): Promise<ApiResult<AnalyticsOverview>> {
  return api<AnalyticsOverview>(adminPath(market, `/analytics${analyticsQuery(params)}`));
}
