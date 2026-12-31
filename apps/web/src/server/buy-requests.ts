import { cache } from 'react';
import {
  isRequestId,
  requestListPath,
  type BuyRequestDetail,
  type BuyRequestPage,
  type BuyRequestViewer,
  type MyBuyRequest,
  type RequestListState,
} from '../lib/buy-requests';
import { api, type ApiResult } from './api';
import { cachedPublic, PUBLIC_TTL } from './public-cache';
import { currentUser } from './session';

/** Alım ilanları (ADR-0134). Liste kısa süre önbellekte; ayrıntı her zaman günceldir. */
export const loadBuyRequests = (state: RequestListState): Promise<ApiResult<BuyRequestPage>> =>
  cachedPublic<BuyRequestPage>(requestListPath(state), PUBLIC_TTL.discovery);

export const loadBuyRequest = cache(async (id: string): Promise<BuyRequestDetail | null> => {
  if (!isRequestId(id)) return null;
  const result = await api<BuyRequestDetail>(`/v1/buy-requests/${id}`, { auth: false });
  return result.ok ? result.data : null;
});

/** Oturum yoksa ya da hesap başka marketteyse null. */
export const loadBuyRequestViewer = cache(async (id: string): Promise<BuyRequestViewer | null> => {
  if (!isRequestId(id) || !(await currentUser())) return null;
  const result = await api<BuyRequestViewer>(`/v1/me/buy-requests/${id}`);
  return result.ok ? result.data : null;
});

export async function loadMyBuyRequests(): Promise<readonly MyBuyRequest[]> {
  const result = await api<{ items: MyBuyRequest[] }>('/v1/me/buy-requests');
  return result.ok ? result.data.items : [];
}
