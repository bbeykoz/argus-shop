import { LOCALES, type Locale } from '@argus/types';
import { NextResponse, type NextRequest } from 'next/server';
import { routeApiGet, sameOrigin } from '../../../server/route-api';

const EMPTY = { categories: [], queries: [] };

/**
 * Başlıktaki arama kutusunun önerileri (giydirme a, ADR-0094): yalnızca bu sitenin sayfalarından;
 * API'deki hız sınırı geçerlidir. Hata durumunda boş öneri: kutu düz form olarak çalışmaya devam eder.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!sameOrigin(request)) return new NextResponse(null, { status: 403 });
  const q = request.nextUrl.searchParams.get('q')?.trim() ?? '';
  const locale = request.nextUrl.searchParams.get('locale') ?? '';
  if (q.length < 1 || q.length > 100 || !(LOCALES as readonly string[]).includes(locale)) {
    return new NextResponse(null, { status: 400 });
  }
  const result = await routeApiGet(
    request,
    `/v1/search/suggest?q=${encodeURIComponent(q)}`,
    locale as Locale,
  );
  return NextResponse.json(result.status === 200 && result.data ? result.data : EMPTY, {
    headers: { 'Cache-Control': 'private, max-age=30' },
  });
}
