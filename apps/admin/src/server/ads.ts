import type { Market } from '@argus/types';
import type {
  AdCampaign,
  AdCampaignDetail,
  AdCampaignStatus,
  AdOptions,
  AdStatRow,
} from '../lib/ads';
import type { Paged } from '../lib/penalties';
import { api, type ApiResult } from './api';
import { adminPath } from './moderation';

/** Reklam kampanyası okuma uçları (ADMIN, ADR-0059). */
export function loadAdOptions(market: Market): Promise<ApiResult<AdOptions>> {
  return api<AdOptions>(adminPath(market, '/ads/options'));
}

export function loadAdCampaigns(
  market: Market,
  status: AdCampaignStatus | null,
  page: number,
): Promise<ApiResult<Paged<AdCampaign>>> {
  const params = new URLSearchParams();
  if (status) params.set('status', status);
  if (page > 0) params.set('page', String(page));
  const query = params.toString();
  return api(adminPath(market, `/ads/campaigns${query ? `?${query}` : ''}`));
}

export function loadAdCampaign(market: Market, id: string): Promise<ApiResult<AdCampaignDetail>> {
  return api<AdCampaignDetail>(adminPath(market, `/ads/campaigns/${encodeURIComponent(id)}`));
}

export function loadAdStats(
  market: Market,
  id: string,
): Promise<ApiResult<{ readonly items: readonly AdStatRow[] }>> {
  return api(adminPath(market, `/ads/campaigns/${encodeURIComponent(id)}/stats`));
}
