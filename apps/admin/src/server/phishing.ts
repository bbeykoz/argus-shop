import type { Market } from '@argus/types';
import type { Paged } from '../lib/penalties';
import type { PhishingDetail, PhishingItem, PhishingStatus } from '../lib/phishing';
import { api, type ApiResult } from './api';
import { adminPath } from './moderation';

/** Şüpheli alan adı okuma uçları (RISK, ADR-0049). */
export function loadPhishingQueue(
  market: Market,
  status: PhishingStatus,
  page: number,
): Promise<ApiResult<Paged<PhishingItem>>> {
  return api(adminPath(market, `/phishing-domains?status=${status}&page=${page}`));
}

export function loadPhishingDomain(market: Market, id: string): Promise<ApiResult<PhishingDetail>> {
  return api<PhishingDetail>(adminPath(market, `/phishing-domains/${encodeURIComponent(id)}`));
}
