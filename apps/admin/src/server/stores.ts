import type { Market } from '@argus/types';
import {
  storeApiPath,
  type StoreFilter,
  type StorePurchasePage,
  type SubscriptionPage,
} from '../lib/stores';
import { api, type ApiResult } from './api';
import { adminPath } from './moderation';

/** Mağaza abonelikleri (FINANCE, ADR-0057). */
export function loadSubscriptions(
  market: Market,
  filter: StoreFilter,
  page: number,
): Promise<ApiResult<SubscriptionPage>> {
  return api<SubscriptionPage>(adminPath(market, storeApiPath(filter, page)));
}

/** Abonelik satışları. */
export function loadStorePurchases(
  market: Market,
  filter: StoreFilter,
  page: number,
): Promise<ApiResult<StorePurchasePage>> {
  return api<StorePurchasePage>(adminPath(market, storeApiPath(filter, page)));
}
