import { getMarketConfig, localizedUrl } from '@argus/config';
import { LOCALES, listingSlugParam } from '@argus/types';
import type { NextRequest } from 'next/server';
import { serverEnv } from '../../../env';
import { resolveRequestMarket } from '../../../lib/market';
import { routeApi } from '../../../server/route-api';

/**
 * Camdaki afişin karekodu (ADR-0143): ilan numarasını ilanın sayfasına çevirir ve okutmayı sayar.
 * Dil ziyaretçinin seçtiği, yoksa marketin dilidir. Bulunamayan ilanda ana sayfa açılır.
 */
export async function GET(request: NextRequest, { params }: RouteContext<'/i/[number]'>) {
  const env = serverEnv();
  const market = resolveRequestMarket(request.headers, env);
  const chosen = request.cookies.get('NEXT_LOCALE')?.value;
  const locale =
    LOCALES.find((candidate) => candidate === chosen) ?? getMarketConfig(market).defaultLocale;
  const { number } = await params;
  const { status, data } = /^\d{1,9}$/.test(number)
    ? await routeApi<{ id: string; slug: string }>(
        request,
        `/v1/listing-numbers/${number}/scan`,
        {},
      )
    : { status: 404, data: null };
  const base = env.siteUrls[market];
  const url =
    status === 200 && data
      ? localizedUrl(base, locale, 'listing', undefined, {
          slug: listingSlugParam(data.slug, data.id),
        })
      : new URL(`/${locale}`, base).href;
  return new Response(null, {
    status: 302,
    headers: { Location: url, 'Cache-Control': 'no-store' },
  });
}
