import type { Market } from '@argus/types';
import type { ReviewQueue } from '../lib/reviews';
import { api, type ApiResult } from './api';
import { adminPath } from './moderation';

/** Yorum kuyruğu (MODERATOR, Faz 8i): onay bekleyen ve şikâyet edilen yorumlar. */
export function loadRatingQueue(market: Market, page: number): Promise<ApiResult<ReviewQueue>> {
  return api<ReviewQueue>(adminPath(market, `/reviews?page=${page}`));
}
