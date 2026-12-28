import { LOCALES, type Locale } from '@argus/types';
import { NextResponse, type NextRequest } from 'next/server';
import { isUuid } from '../../../../lib/listing-api';
import { routeApiUpload, sameOrigin } from '../../../../server/route-api';

/** Tarayıcı fotoğrafı 640 piksele küçültür; bundan büyüğü sitenin formundan gelmemiştir. */
const MAX_BYTES = 1024 * 1024;

/**
 * Fotoğrafla arama (rakip 3c, ADR-0124): fotoğraf API'ye aktarılır, saklanmaz. Dönen kimlikle
 * arama sayfası açılır. Hata iletisi sayfanın dilindedir.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!sameOrigin(request)) return new NextResponse(null, { status: 403 });
  const locale = request.nextUrl.searchParams.get('locale') ?? '';
  const size = Number(request.headers.get('content-length'));
  if (
    !(LOCALES as readonly string[]).includes(locale) ||
    request.headers.get('content-type') !== 'image/jpeg' ||
    !Number.isInteger(size) ||
    size <= 0 ||
    size > MAX_BYTES
  ) {
    return new NextResponse(null, { status: 400 });
  }
  const result = await routeApiUpload<{ readonly id?: string; readonly message?: string }>(
    request,
    '/v1/search/photo',
    locale as Locale,
    { type: 'image/jpeg', bytes: await request.arrayBuffer() },
  );
  if (result.status === 200 && isUuid(result.data?.id)) {
    return NextResponse.json({ id: result.data.id });
  }
  return NextResponse.json(
    { message: result.data?.message ?? null },
    { status: result.status === 200 ? 502 : result.status },
  );
}
