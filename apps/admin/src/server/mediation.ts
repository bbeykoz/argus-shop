import type { Market } from '@argus/types';
import type { MediationDetail, MediationQueue, MediationView } from '../lib/mediation';
import { api, type ApiResult } from './api';
import { adminPath } from './moderation';

/** Aracılı devir okuma uçları (`/v1/admin/:market/mediation`, SUPPORT). */
export function loadMediationQueue(
  market: Market,
  view: MediationView,
): Promise<ApiResult<MediationQueue>> {
  return api<MediationQueue>(adminPath(market, `/mediation?view=${view}`));
}

export function loadMediationOrder(
  market: Market,
  id: string,
): Promise<ApiResult<MediationDetail>> {
  return api<MediationDetail>(adminPath(market, `/mediation/${encodeURIComponent(id)}`));
}
