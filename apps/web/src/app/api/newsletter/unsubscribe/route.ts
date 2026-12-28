import { getMarketConfig, localizedUrl } from '@argus/config';
import { NextResponse, type NextRequest } from 'next/server';
import { serverEnv } from '../../../../env';
import { resolveRequestMarket } from '../../../../lib/market';
import { routeApi } from '../../../../server/route-api';

const tokenOf = (request: NextRequest) => request.nextUrl.searchParams.get('token') ?? '';

/**
 * E-posta uygulamasının "abonelikten çık" düğmesi (RFC 8058). İstek e-posta sağlayıcısından gelir:
 * çerez ve kaynak denetimi yoktur, yalnızca bülteni kapatabilen imzalı anahtar yeter.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const { status } = await routeApi(request, '/v1/newsletter/unsubscribe', {
    token: tokenOf(request),
  });
  return new NextResponse(null, { status: status === 204 ? 200 : status });
}

/** Adresi tarayıcıda açan kişi tek düğmeli sayfaya gider; bağlantı tarayıcıları kimseyi çıkarmaz. */
export function GET(request: NextRequest): NextResponse {
  const env = serverEnv();
  const market = resolveRequestMarket(request.headers, env);
  const { defaultLocale } = getMarketConfig(market);
  return NextResponse.redirect(
    localizedUrl(env.siteUrls[market], defaultLocale, 'newsletterUnsubscribe', {
      token: tokenOf(request),
    }),
    303,
  );
}
