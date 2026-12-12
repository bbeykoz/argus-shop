import { NextResponse, type NextRequest } from 'next/server';
import { impressionTokens } from '../../../../lib/ad-token';
import { routeApi, sameOrigin } from '../../../../server/route-api';

/** Gösterim (ADR-0059): sayfadaki görünür reklamların jetonları; tekilleştirme API'de. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!sameOrigin(request)) return new NextResponse(null, { status: 403 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  const tokens = impressionTokens(body);
  if (!tokens) return new NextResponse(null, { status: 400 });
  await routeApi(request, '/v1/ads/impressions', { tokens });
  return new NextResponse(null, { status: 204 });
}
