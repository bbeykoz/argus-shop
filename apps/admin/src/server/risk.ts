import type { Market } from '@argus/types';
import type { RiskDetail, RiskSummary, RiskView } from '../lib/risk';
import { api, type ApiResult } from './api';
import { adminPath } from './moderation';

/** Risk incelemesi okuma uçları (`/v1/admin/:market/risk`, RISK). */
export function loadRiskQueue(
  market: Market,
  view: RiskView,
): Promise<ApiResult<{ readonly items: readonly RiskSummary[] }>> {
  return api(adminPath(market, `/risk?view=${view}`));
}

export function loadRiskOrder(market: Market, id: string): Promise<ApiResult<RiskDetail>> {
  return api<RiskDetail>(adminPath(market, `/risk/${encodeURIComponent(id)}`));
}
