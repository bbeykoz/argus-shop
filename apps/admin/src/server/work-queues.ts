import type { Market } from '@argus/types';
import type { WorkQueue } from '../lib/work-queues';
import { api, type ApiResult } from './api';
import { adminPath } from './moderation';

/** Personelin rolüne göre bekleyen iş sayıları (vitrin 3). */
export function loadWorkQueues(
  market: Market,
): Promise<ApiResult<{ readonly items: readonly WorkQueue[] }>> {
  return api(adminPath(market, '/work-queues'));
}
