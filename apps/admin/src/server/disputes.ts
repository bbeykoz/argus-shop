import type { Market } from '@argus/types';
import type { ArbitrationDetail, ArbitrationSummary, ArbitrationView } from '../lib/disputes';
import { api, type ApiResult } from './api';
import { adminPath } from './moderation';

/** Hakem paneli okuma uçları (`/v1/admin/:market/disputes`, ARBITER). */
export function loadArbitrationQueue(
  market: Market,
  view: ArbitrationView,
): Promise<ApiResult<{ readonly items: readonly ArbitrationSummary[] }>> {
  return api(adminPath(market, `/disputes?view=${view}`));
}

export function loadArbitration(market: Market, id: string): Promise<ApiResult<ArbitrationDetail>> {
  return api<ArbitrationDetail>(adminPath(market, `/disputes/${encodeURIComponent(id)}`));
}
