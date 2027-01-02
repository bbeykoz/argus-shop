import type { Market } from '@argus/types';
import type { FaqAdminView } from '../lib/faq';
import { api, type ApiResult } from './api';
import { adminPath } from './moderation';

/** Sık sorulan sorular ve düzenlenecek metinleri (`/v1/admin/:market/faq`, ADMIN, ADR-0153). */
export function loadFaq(market: Market): Promise<ApiResult<FaqAdminView>> {
  return api<FaqAdminView>(adminPath(market, '/faq'));
}
