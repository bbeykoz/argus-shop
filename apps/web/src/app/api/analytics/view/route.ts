import { NextResponse, type NextRequest } from 'next/server';
import { viewedListing } from '../../../../lib/analytics';
import { routeApi, sameOrigin } from '../../../../server/route-api';

/**
 * İlan görüntüleme (ADR-0063): yalnızca bu sitenin ilan sayfasından. Çerez ve ziyaretçi bilgisi
 * gönderilmez; sayım ve hız sınırı API'de.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!sameOrigin(request)) return new NextResponse(null, { status: 403 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  const listingId = viewedListing(body);
  if (!listingId) return new NextResponse(null, { status: 400 });
  await routeApi(request, '/v1/analytics/listing-views', { listingId });
  return new NextResponse(null, { status: 204 });
}
