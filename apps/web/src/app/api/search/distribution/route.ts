import { LOCALES, type Locale } from '@argus/types';
import { NextResponse, type NextRequest } from 'next/server';
import { routeApiGet, sameOrigin } from '../../../../server/route-api';

const ATTRIBUTE = /^[a-zA-Z][a-zA-Z0-9_]{0,49}$/;
const MAX_SEARCH = 4000;

/**
 * Araç çubuğundaki aralık seçicinin dağılımı ve canlı ilan sayısı (giydirme b3). Yalnızca bu
 * sitenin sayfalarından; arama parametrelerini API doğrular. Hatada 502: panel çubuksuz çalışır.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!sameOrigin(request)) return new NextResponse(null, { status: 403 });
  const params = request.nextUrl.searchParams;
  const locale = params.get('locale') ?? '';
  const attribute = params.get('attribute') ?? '';
  const search = params.get('search') ?? '';
  if (
    !ATTRIBUTE.test(attribute) ||
    search.length > MAX_SEARCH ||
    !(LOCALES as readonly string[]).includes(locale)
  ) {
    return new NextResponse(null, { status: 400 });
  }
  const query = new URLSearchParams(search);
  query.set('attribute', attribute);
  const result = await routeApiGet(
    request,
    `/v1/search/distribution?${query.toString()}`,
    locale as Locale,
  );
  if (result.status !== 200 || !result.data) return new NextResponse(null, { status: 502 });
  return NextResponse.json(result.data, { headers: { 'Cache-Control': 'private, max-age=30' } });
}
