import { LOCALES, type Locale } from '@argus/types';
import { NextResponse, type NextRequest } from 'next/server';
import { START_SCOPES, type StartScope } from '../../../../lib/search-start';
import { sameOrigin } from '../../../../server/route-api';
import { loadSearchStart } from '../../../../server/search-start';

/**
 * Boş arama kutusunun önerileri (ADR-0110): yalnızca bu sitenin sayfalarından. Yanıt market ve
 * dil başına önbellektedir; API'ye her tıklamada gidilmez.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!sameOrigin(request)) return new NextResponse(null, { status: 403 });
  const scope = request.nextUrl.searchParams.get('scope') ?? '';
  const locale = request.nextUrl.searchParams.get('locale') ?? '';
  if (
    !(START_SCOPES as readonly string[]).includes(scope) ||
    !(LOCALES as readonly string[]).includes(locale)
  ) {
    return new NextResponse(null, { status: 400 });
  }
  const start = await loadSearchStart(request, scope as StartScope, locale as Locale);
  return NextResponse.json(start, { headers: { 'Cache-Control': 'private, max-age=60' } });
}
