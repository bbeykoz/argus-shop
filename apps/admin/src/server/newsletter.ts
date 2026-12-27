import type { Locale, Market } from '@argus/types';
import type { NewsletterOverview, NewsletterPreview } from '../lib/newsletter';
import { api, type ApiResult } from './api';
import { adminPath } from './moderation';

/** Haftalık bülten (ADMIN, ADR-0122). */
export const loadNewsletter = (market: Market): Promise<ApiResult<NewsletterOverview>> =>
  api<NewsletterOverview>(adminPath(market, '/newsletter'));

export const loadNewsletterPreview = (
  market: Market,
  locale: Locale,
): Promise<ApiResult<NewsletterPreview>> =>
  api<NewsletterPreview>(adminPath(market, `/newsletter/preview?locale=${locale}`));
