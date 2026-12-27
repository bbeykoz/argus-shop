import { LOCALES, type Locale } from '@argus/types';
import { NextResponse, type NextRequest } from 'next/server';
import type { ReadableStream } from 'node:stream/web';
import { isUuid, type OwnListingVideo } from '../../../../../lib/listing-api';
import { putStream } from '../../../../../lib/put-stream';
import { api, type ApiError } from '../../../../../server/api';
import { sameOrigin } from '../../../../../server/route-api';

interface UploadTicket {
  readonly key: string;
  readonly uploadUrl: string;
  readonly headers: Readonly<Record<string, string>>;
}

const refuse = (error: Pick<ApiError, 'status' | 'message'>) =>
  NextResponse.json({ message: error.message }, { status: error.status });

/**
 * İlan videosunu yükler (rakip 3b, ADR-0123). Server Action gövdeyi belleğe alır ve boyutu
 * sınırlıdır; bu yol dosyayı akışla depoya aktarır ve tarayıcı ilerlemeyi gösterebilir. Tür,
 * boyut, günlük sınır ve sahiplik API'de denetlenir.
 */
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const { id } = await params;
  const size = Number(request.headers.get('content-length'));
  if (!sameOrigin(request) || !isUuid(id) || !request.body || !Number.isInteger(size)) {
    return new NextResponse(null, { status: 400 });
  }
  const asked = request.nextUrl.searchParams.get('locale');
  const locale = LOCALES.find((candidate): candidate is Locale => candidate === asked);
  const path = `/v1/me/listings/${id}/video`;
  const ticket = await api<UploadTicket>(`${path}/upload-url`, {
    method: 'POST',
    body: { contentType: request.headers.get('content-type') ?? '', size },
    locale,
  });
  if (!ticket.ok) return refuse(ticket.error);
  try {
    const { uploadUrl, headers } = ticket.data;
    const status = await putStream(
      uploadUrl,
      headers,
      request.body as unknown as ReadableStream,
      size,
    );
    if (status !== 200) return new NextResponse(null, { status: 502 });
  } catch {
    // Kullanıcı vazgeçti veya depo yanıt vermedi; yarım dosya temizlikte silinir.
    return new NextResponse(null, { status: 502 });
  }
  const result = await api<{ video: OwnListingVideo }>(path, {
    method: 'POST',
    body: { key: ticket.data.key },
    locale,
  });
  return result.ok ? NextResponse.json(result.data) : refuse(result.error);
}
