import { isDepartmentId } from '@argus/config';
import { formatMoney } from '@argus/i18n';
import { listingSlugParam, LOCALES, type Locale } from '@argus/types';
import { NextResponse, type NextRequest } from 'next/server';
import { getPathname } from '../../../../i18n/navigation';
import type { FreshProduct } from '../../../../lib/departments';
import type { SearchResult } from '../../../../lib/listing-api';
import { routeApiGet, sameOrigin } from '../../../../server/route-api';

const COUNT = 4;

/**
 * Araç çubuğu panelindeki "Yeni gelenler" (giydirme d4): bölümün en yeni fotoğraflı mağaza
 * ürünleri. Yalnızca bu sitenin sayfalarından; hata durumunda boş liste, panel onsuz çalışır.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  if (!sameOrigin(request)) return new NextResponse(null, { status: 403 });
  const { id } = await params;
  const locale = request.nextUrl.searchParams.get('locale') ?? '';
  if (!isDepartmentId(id) || !(LOCALES as readonly string[]).includes(locale)) {
    return new NextResponse(null, { status: 400 });
  }
  const result = await routeApiGet<SearchResult>(
    request,
    `/v1/search?store=true&department=${id}&photos=true&sort=newest&size=${COUNT}`,
    locale as Locale,
  );
  const cards = result.status === 200 && result.data ? result.data.items : [];
  const items = cards.flatMap((card): FreshProduct[] =>
    card.cover
      ? [
          {
            id: card.id,
            title: card.title,
            cover: card.cover,
            price: card.price ? formatMoney(card.price, locale as Locale) : null,
            href: getPathname({
              href: {
                pathname: '/listing/[slug]',
                params: { slug: listingSlugParam(card.slug, card.id) },
              },
              locale: locale as Locale,
            }),
          },
        ]
      : [],
  );
  return NextResponse.json({ items }, { headers: { 'Cache-Control': 'private, max-age=60' } });
}
