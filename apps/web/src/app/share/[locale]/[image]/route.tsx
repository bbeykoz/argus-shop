import { getTranslations } from 'next-intl/server';
import { NextResponse, type NextRequest } from 'next/server';
import { serverEnv } from '../../../../env';
import type { CategoryNode } from '../../../../lib/listing-api';
import { resolveRequestMarket } from '../../../../lib/market';
import { parseShareImage } from '../../../../lib/share-image';
import { routeApiGet } from '../../../../server/route-api';
import { renderShareImage, shareContent } from '../../../../server/share-image';

/** Bellekte tutulan görsel sayısı (her biri yaklaşık 60 KB). */
const KEEP = 48;
const images = new Map<string, ArrayBuffer>();

/**
 * Bağlantı paylaşılınca görünen görsel (göze çarpanlar 6, ADR-0135): `/share/tr/world-games.png`.
 * Metin adresten alınmaz; konu sitenin kendi sayfalarından biridir, yoksa 404.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ locale: string; image: string }> },
): Promise<Response> {
  const { locale, image } = await params;
  const wanted = parseShareImage(locale, image);
  if (!wanted) return new NextResponse(null, { status: 404 });
  const key = `${resolveRequestMarket(request.headers, serverEnv())}|${locale}|${image}`;
  let body = images.get(key);
  if (!body) {
    const content = await shareContent(wanted.locale, wanted.target, async () => {
      const { data } = await routeApiGet<CategoryNode[]>(request, '/v1/categories', locale);
      return data ?? [];
    });
    if (!content) return new NextResponse(null, { status: 404 });
    const t = await getTranslations({ locale: wanted.locale, namespace: 'common' });
    body = await renderShareImage(content, t('appName'));
    if (images.size >= KEEP) images.delete(images.keys().next().value as string);
    images.set(key, body);
  }
  return new Response(body, {
    headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' },
  });
}
