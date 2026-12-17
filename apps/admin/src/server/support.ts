import type { Market } from '@argus/types';
import {
  deskQuery,
  type DeskQueue,
  type DeskTicket,
  type DeskView,
  type SupportCategory,
} from '../lib/support';
import { api, type ApiResult } from './api';
import { adminPath } from './moderation';

/** Destek masası okuma uçları (`/v1/admin/:market/support`, SUPPORT). */
export function loadSupportQueue(
  market: Market,
  view: DeskView,
  category: SupportCategory | undefined,
  page: number,
): Promise<ApiResult<DeskQueue>> {
  return api<DeskQueue>(adminPath(market, `/support?${deskQuery(view, category, page)}`));
}

export function loadSupportTicket(market: Market, id: string): Promise<ApiResult<DeskTicket>> {
  return api<DeskTicket>(adminPath(market, `/support/${encodeURIComponent(id)}`));
}
