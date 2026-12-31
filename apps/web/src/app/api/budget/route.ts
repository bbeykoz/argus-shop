import { LOCALES, type Locale } from '@argus/types';
import { NextResponse, type NextRequest } from 'next/server';
import { serverEnv } from '../../../env';
import { parseBudget } from '../../../lib/budget';
import { resolveRequestMarket } from '../../../lib/market';
import { loadBudget } from '../../../server/budget';
import { routeApiGet, sameOrigin } from '../../../server/route-api';

/**
 * "Bütçene göre bul" (göze çarpanlar 6): kaydırıcının durağına uyan araç ve evler. Yalnızca bu
 * sitenin sayfalarından; hatada 502, sayfa son sonucu göstermeyi sürdürür.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!sameOrigin(request)) return new NextResponse(null, { status: 403 });
  const { searchParams } = request.nextUrl;
  const locale = searchParams.get('locale') ?? '';
  const market = resolveRequestMarket(request.headers, serverEnv());
  const budget = parseBudget(market, searchParams.get('mode'), searchParams.get('step'));
  if (!budget || !(LOCALES as readonly string[]).includes(locale)) {
    return new NextResponse(null, { status: 400 });
  }
  const answer = await loadBudget(market, locale as Locale, budget, async <T>(path: string) => {
    const { status, data } = await routeApiGet<T>(request, path, locale);
    return status === 200 ? data : null;
  });
  if (!answer) return new NextResponse(null, { status: 502 });
  return NextResponse.json(answer, { headers: { 'Cache-Control': 'private, max-age=60' } });
}
