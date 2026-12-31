import type { Market } from '@argus/types';
import type { BuyRequestQueue } from '../lib/buy-requests';
import { api, type ApiResult } from './api';
import { adminPath } from './moderation';

/** Şikâyet edilen alım ilanları (MODERATOR, ADR-0134). */
export function loadBuyRequestQueue(
  market: Market,
  page: number,
): Promise<ApiResult<BuyRequestQueue>> {
  return api<BuyRequestQueue>(adminPath(market, `/buy-requests?page=${page}`));
}
