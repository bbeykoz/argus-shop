import { NextResponse, type NextRequest } from 'next/server';
import { isAdToken, safeTarget } from '../../../../lib/ad-token';
import { routeApi } from '../../../../server/route-api';

/**
 * Reklam tıklaması (ADR-0059): jeton API'ye iletilir, tıklama sayılır ve reklamverenin adresine
 * yönlendirilir. Hedef jetonda değil veritabanındadır (açık yönlendirme yok). Geçersiz jeton
 * ana sayfaya döner.
 */
export async function GET(
  request: NextRequest,
  { params }: RouteContext<'/api/ad/[token]'>,
): Promise<NextResponse> {
  const { token } = await params;
  const home = new URL('/', request.url);
  if (!isAdToken(token)) return noStore(NextResponse.redirect(home, 302));
  const result = await routeApi<{ url?: unknown }>(request, '/v1/ads/clicks', { token });
  const target = result.status === 200 ? safeTarget(result.data?.url) : null;
  return noStore(NextResponse.redirect(target ?? home, 302));
}

function noStore(response: NextResponse): NextResponse {
  response.headers.set('Cache-Control', 'no-store');
  response.headers.set('X-Robots-Tag', 'noindex');
  return response;
}
