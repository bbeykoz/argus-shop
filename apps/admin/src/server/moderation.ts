import type { Market } from '@argus/types';
import type {
  ListingReport,
  MessageReportDetail,
  MessageReportQueue,
  ModerationListing,
  ReportQueue,
  ReviewQueue,
  RuleList,
  VideoQueue,
} from '../lib/moderation';
import { marketSegment } from '../lib/staff';
import { api, type ApiResult } from './api';

/** Moderasyon okuma uçları (`/v1/admin/:market/...`). */
export function adminPath(market: Market, path: string): string {
  return `/v1/admin/${marketSegment(market)}${path}`;
}

export function loadReviewQueue(
  market: Market,
  filter: { readonly flagged?: 'true' | 'false' | undefined; readonly cursor?: string | undefined },
): Promise<ApiResult<ReviewQueue>> {
  const query = new URLSearchParams();
  if (filter.flagged) query.set('flagged', filter.flagged);
  if (filter.cursor) query.set('cursor', filter.cursor);
  const text = query.toString();
  return api<ReviewQueue>(adminPath(market, `/listings/review${text ? `?${text}` : ''}`));
}

export function loadModerationListing(
  market: Market,
  id: string,
): Promise<ApiResult<ModerationListing>> {
  return api<ModerationListing>(adminPath(market, `/listings/${encodeURIComponent(id)}`));
}

export function loadVideoQueue(market: Market, page: number): Promise<ApiResult<VideoQueue>> {
  return api<VideoQueue>(adminPath(market, `/listing-videos?page=${page}`));
}

export function loadListingReports(
  market: Market,
  id: string,
): Promise<ApiResult<{ items: ListingReport[] }>> {
  return api<{ items: ListingReport[] }>(
    adminPath(market, `/reports/listings/${encodeURIComponent(id)}`),
  );
}

export function loadReportQueue(market: Market, page: number): Promise<ApiResult<ReportQueue>> {
  return api<ReportQueue>(adminPath(market, `/reports?page=${page}`));
}

export function loadRules(market: Market, query: string): Promise<ApiResult<RuleList>> {
  return api<RuleList>(adminPath(market, `/moderation/rules${query}`));
}

export function loadMessageReportQueue(
  market: Market,
  page: number,
): Promise<ApiResult<MessageReportQueue>> {
  return api<MessageReportQueue>(adminPath(market, `/message-reports?page=${page}`));
}

/** Okuma denetim kaydına yazılır (API): özel yazışmayı kim, ne zaman okudu. */
export function loadMessageReport(
  market: Market,
  id: string,
): Promise<ApiResult<MessageReportDetail>> {
  return api<MessageReportDetail>(adminPath(market, `/message-reports/${encodeURIComponent(id)}`));
}
