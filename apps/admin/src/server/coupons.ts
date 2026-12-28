import type { CouponSource } from '@argus/config';
import type { Market } from '@argus/types';
import { couponQuery, type CouponPage } from '../lib/coupons';
import { api, type ApiResult } from './api';
import { adminPath } from './moderation';

/** Argus ve mağaza kuponları (FINANCE, ADR-0119). */
export function loadCoupons(
  market: Market,
  source: CouponSource | undefined,
  page: number,
): Promise<ApiResult<CouponPage>> {
  return api<CouponPage>(adminPath(market, `/coupons${couponQuery(source, page)}`));
}
