import { listingSlugParam } from '@argus/types';
import { buttonVariants, Card } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { SwapTable, type SwapListing } from '../../../../components/swap/swap-table';
import { getPathname, Link } from '../../../../i18n/navigation';
import { isUuid, type ListingSummary, type Page } from '../../../../lib/listing-api';
import { api } from '../../../../server/api';
import { pageContext } from '../../../../server/context';
import { loadPublicListing } from '../../../../server/listings';
import { requireUser } from '../../../../server/require-user';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.swap');
  return { title: t('title'), robots: { index: false } };
}

/**
 * Takas masası (ADR-0148): takasa açık ilanın yanına kendi ilanı konur, site farkı hesaplar. Teklif
 * sohbete gider; ödeme açılmaz.
 */
export default async function SwapPage({ params }: PageProps<'/[locale]/swap/[listingId]'>) {
  const { listingId } = await params;
  const me = await requireUser({ pathname: '/swap/[listingId]', params: { listingId } });
  if (!isUuid(listingId)) notFound();
  const { market, locale } = await pageContext();
  const listing = await loadPublicListing(listingId);
  if (
    !listing?.swap ||
    !listing.price ||
    listing.status !== 'ACTIVE' ||
    me.market !== market ||
    me.id === listing.seller.id
  ) {
    notFound();
  }
  const t = await getTranslations('web.swap');
  const own = await api<Page<ListingSummary>>('/v1/me/listings?status=ACTIVE');
  const mine = (own.ok ? own.data.items : []).flatMap((item): SwapListing[] =>
    item.price
      ? [{ id: item.id, title: item.title, cover: item.cover, priceMinor: item.price.amountMinor }]
      : [],
  );
  const theirs: SwapListing = {
    id: listing.id,
    title: listing.title,
    cover: listing.photos[0]?.thumb ?? null,
    priceMinor: listing.price.amountMinor,
  };
  const back = getPathname({
    href: {
      pathname: '/listing/[slug]',
      params: { slug: listingSlugParam(listing.slug, listing.id) },
    },
    locale,
  });
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-5 px-4 py-8" data-testid="swap-page">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">{t('title')}</h1>
        <p className="text-sm text-muted-foreground">{t('description')}</p>
      </div>
      <Card>
        {mine.length > 0 ? (
          <SwapTable
            theirs={theirs}
            mine={mine}
            currency={listing.price.currency}
            locale={locale}
            backHref={back}
          />
        ) : (
          <div
            className="flex flex-col items-center gap-3 rounded-xl bg-muted/50 p-8 text-center"
            data-testid="swap-empty"
          >
            <p className="text-sm text-muted-foreground">{t('empty')}</p>
            <Link href="/post-listing" className={buttonVariants()}>
              {t('post')}
            </Link>
          </div>
        )}
      </Card>
    </div>
  );
}
