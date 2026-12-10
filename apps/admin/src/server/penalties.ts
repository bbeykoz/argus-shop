import type { Market } from '@argus/types';
import type {
  AppealDetail,
  AppealQueueItem,
  DsaDetail,
  DsaQueueItem,
  Paged,
  PenaltyHistory,
} from '../lib/penalties';
import { api, type ApiResult } from './api';
import { adminPath } from './moderation';

/** Yaptırım, itiraz ve DSA bildirimi okuma uçları (MODERATOR, ADR-0048). */
export function loadPenaltyHistory(
  market: Market,
  userId: string,
): Promise<ApiResult<PenaltyHistory>> {
  return api<PenaltyHistory>(adminPath(market, `/users/${encodeURIComponent(userId)}/penalties`));
}

export function loadAppealQueue(
  market: Market,
  page: number,
): Promise<ApiResult<Paged<AppealQueueItem>>> {
  return api(adminPath(market, `/penalty-appeals?page=${page}`));
}

export function loadAppeal(market: Market, id: string): Promise<ApiResult<AppealDetail>> {
  return api<AppealDetail>(adminPath(market, `/penalty-appeals/${encodeURIComponent(id)}`));
}

export function loadDsaQueue(
  market: Market,
  page: number,
): Promise<ApiResult<Paged<DsaQueueItem>>> {
  return api(adminPath(market, `/dsa-notices?page=${page}`));
}

export function loadDsaNotice(market: Market, id: string): Promise<ApiResult<DsaDetail>> {
  return api<DsaDetail>(adminPath(market, `/dsa-notices/${encodeURIComponent(id)}`));
}
