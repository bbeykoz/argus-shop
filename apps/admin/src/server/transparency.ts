import type { Market } from '@argus/types';
import { transparencyQuery, type TransparencyReport } from '../lib/transparency';
import { api, type ApiResult } from './api';
import { adminPath } from './moderation';

type Params = Readonly<Record<string, string | string[] | undefined>>;

/** Şeffaflık raporu (MODERATOR, ADMIN; ADR-0065). */
export function loadTransparency(
  market: Market,
  params: Params,
): Promise<ApiResult<TransparencyReport>> {
  return api<TransparencyReport>(adminPath(market, `/transparency${transparencyQuery(params)}`));
}
