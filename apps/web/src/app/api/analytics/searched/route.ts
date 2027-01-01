import { NextResponse, type NextRequest } from 'next/server';
import { searchedQuery } from '../../../../lib/analytics';
import { routeApi, sameOrigin } from '../../../../server/route-api';

/** Sonuç veren arama (ADR-0146): yalnızca bu sitenin arama sayfasından. Sayım API'de. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!sameOrigin(request)) return new NextResponse(null, { status: 403 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  const searched = searchedQuery(body);
  if (!searched) return new NextResponse(null, { status: 400 });
  await routeApi(request, '/v1/search-trends', searched);
  return new NextResponse(null, { status: 204 });
}
