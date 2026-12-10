import type { Market } from '@argus/types';
import type { FeesAdminView } from '../lib/fees';
import { api, type ApiResult } from './api';
import { adminPath } from './moderation';

/** Komisyon tablosu (`/v1/admin/:market/fees`, ADMIN). */
export function loadFees(market: Market): Promise<ApiResult<FeesAdminView>> {
  return api<FeesAdminView>(adminPath(market, '/fees'));
}
