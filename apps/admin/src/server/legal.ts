import type { Market } from '@argus/types';
import type { LegalAdminDocument, LegalAdminView } from '../lib/legal';
import { api, type ApiResult } from './api';
import { adminPath } from './moderation';

/** Yasal metinler özeti (`/v1/admin/:market/legal`, ADMIN, ADR-0066). */
export function loadLegal(market: Market): Promise<ApiResult<LegalAdminView>> {
  return api<LegalAdminView>(adminPath(market, '/legal'));
}

/** Türün güncel metinleri (yeni sürüm formu) ve sürüm geçmişi. */
export function loadLegalDocument(
  market: Market,
  slug: string,
): Promise<ApiResult<LegalAdminDocument>> {
  return api<LegalAdminDocument>(adminPath(market, `/legal/${encodeURIComponent(slug)}`));
}
