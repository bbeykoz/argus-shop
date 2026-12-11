import type { Market } from '@argus/types';
import { promotionQuery, type promotionFilter, type PromotionPage } from '../lib/promotions';
import { api, type ApiResult } from './api';
import { adminPath } from './moderation';

/** Doping satışları (FINANCE, ADR-0056). */
export function loadPromotions(
  market: Market,
  filter: ReturnType<typeof promotionFilter>,
  page: number,
): Promise<ApiResult<PromotionPage>> {
  return api<PromotionPage>(adminPath(market, `/promotions${promotionQuery(filter, page)}`));
}
