import { NextResponse, type NextRequest } from 'next/server';
import { serverEnv } from '../../../../../env';
import type { PublicListing } from '../../../../../lib/listing-api';
import { resolveRequestMarket } from '../../../../../lib/market';
import { parseStory } from '../../../../../lib/story-card';
import { routeApiBytes, routeApiGet } from '../../../../../server/route-api';
import { renderStoryCard, storyContent } from '../../../../../server/story-card';

/** Bellekte tutulan kart sayısı (her biri yaklaşık 1 MB). */
const KEEP = 12;
const cards = new Map<string, ArrayBuffer>();

/**
 * İlanın hikâye kartı (ADR-0150): `/share/tr/story/<ilan>.png`. Kart her istekte ilanın güncel
 * haliyle karşılaştırılır; fiyat ya da fotoğraf değişince yeniden çizilir.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ locale: string; listing: string }> },
): Promise<Response> {
  const { locale, listing: file } = await params;
  const wanted = parseStory(locale, file);
  if (!wanted) return new NextResponse(null, { status: 404 });
  const path = `/v1/listings/${wanted.listingId}`;
  const { status, data } = await routeApiGet<PublicListing>(request, path, wanted.locale);
  if (status !== 200 || !data) {
    return new NextResponse(null, { status: status === 200 ? 502 : status });
  }
  const market = resolveRequestMarket(request.headers, serverEnv());
  const content = await storyContent(market, wanted.locale, data);
  if (!content) return new NextResponse(null, { status: 404 });
  const key = JSON.stringify([content, data.photos[0]?.id ?? null]);
  let body = cards.get(key);
  if (!body) {
    const photo = data.photos.length
      ? await routeApiBytes(request, `${path}/story-photo`, wanted.locale)
      : null;
    body = await renderStoryCard(content, photo?.bytes ?? null);
    // Fotoğraf okunamadıysa kart simgeyle gösterilir ama saklanmaz: sonraki istek yeniden dener.
    if (!photo || photo.bytes) {
      if (cards.size >= KEEP) cards.delete(cards.keys().next().value as string);
      cards.set(key, body);
    }
  }
  return new Response(body, {
    headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=300' },
  });
}
