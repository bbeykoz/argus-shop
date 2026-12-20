import type { Locale } from '@argus/types';
import { Badge, buttonVariants, Card } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { CardGrid, ListingCard } from '../../../../components/listing/listing-card';
import { serverEnv } from '../../../../env';
import { getPathname, Link } from '../../../../i18n/navigation';
import { isUuid, type ListingCard as Card_, type Page } from '../../../../lib/listing-api';
import { alternateLanguages, metaDescription } from '../../../../lib/listing-seo';
import { api } from '../../../../server/api';
import { pageContext } from '../../../../server/context';
import { loadPublicStore } from '../../../../server/stores';
import { getMarketConfig } from '@argus/config';
import { decodeId } from '@argus/types';
import { SellerReviews } from '../../../../components/reviews/seller-reviews';
import { Stars } from '../../../../components/reviews/stars';
import { isReviewId, ratingFilter } from '../../../../lib/reviews';
import { loadSellerReviews } from '../../../../server/reviews';
import { currentUser } from '../../../../server/session';

export async function generateMetadata({
  params,
}: PageProps<'/[locale]/store/[slug]'>): Promise<Metadata> {
  const { slug } = await params;
  const store = await loadPublicStore(slug);
  if (!store) return {};
  const { market, locale, config } = await pageContext();
  const base = serverEnv().siteUrls[market];
  const path = (l: Locale) =>
    getPathname({ href: { pathname: '/store/[slug]', params: { slug } }, locale: l });
  const url = `${base}${path(locale)}`;
  const description = store.about ? metaDescription(store.about) : undefined;
  return {
    title: store.name,
    ...(description ? { description } : {}),
    alternates: { canonical: url, languages: alternateLanguages(base, config.defaultLocale, path) },
    openGraph: {
      type: 'website',
      url,
      title: store.name,
      ...(description ? { description } : {}),
      locale,
      ...(store.logoUrl ? { images: [{ url: store.logoUrl }] } : {}),
    },
  };
}

/**
 * Mağaza sayfası (Faz 8f, ADR-0057, SSR): kapak, logo, ad, tanıtım, şehir, plan kategorileri ve
 * mağazanın yayındaki ilanları. Yalnızca etkin abonelikte görünür; değilse 404.
 */
export default async function StorePage({
  params,
  searchParams,
}: PageProps<'/[locale]/store/[slug]'>) {
  const { slug } = await params;
  const store = await loadPublicStore(slug);
  if (!store) notFound();
  const t = await getTranslations('web.storePage');
  const tCategories = await getTranslations('web.store.categories');
  const { locale, date } = await pageContext();
  const query = await searchParams;
  const { cursor } = query;
  // Puan ve yorumlar (Faz 8i): satıcının yorumları mağaza sayfasında da.
  const rating = ratingFilter(query.rating);
  const sellerMarket = decodeId(store.sellerId)?.market;
  const [reviews, me] = await Promise.all([
    loadSellerReviews(
      store.sellerId,
      rating,
      isReviewId(query.reviews) ? query.reviews : undefined,
    ),
    currentUser(),
  ]);
  const tReviews = await getTranslations('web.reviews');
  const average = reviews?.stats.average ?? null;
  const listings = await api<Page<Card_>>(
    `/v1/users/${store.sellerId}/listings${isUuid(cursor) ? `?cursor=${cursor}` : ''}`,
    { auth: false },
  );
  const items = listings.ok ? listings.data.items : [];
  const category = (key: string) => (tCategories.has(key) ? tCategories(key) : key);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-10" data-testid="store-page">
      <Card className="flex flex-col gap-0 overflow-hidden p-0">
        {store.coverUrl ? (
          // İmzalı, süreli depo adresi.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={store.coverUrl}
            alt=""
            fetchPriority="high"
            decoding="async"
            className="h-40 w-full object-cover sm:h-56"
          />
        ) : (
          <div aria-hidden className="h-24 w-full bg-muted sm:h-32" />
        )}
        <div className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center">
          {store.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={store.logoUrl}
              alt=""
              width={96}
              height={96}
              className="h-24 w-24 rounded-xl border border-border bg-card object-cover"
            />
          ) : null}
          <div className="flex flex-1 flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold" data-testid="store-name">
                {store.name}
              </h1>
              <Badge tone="primary" data-testid="store-badge">
                {t('badge')}
              </Badge>
            </div>
            <p className="text-sm text-muted-foreground">
              {[store.city, t('since', { date: date(store.since) })].filter(Boolean).join(' · ')}
            </p>
            {average !== null && reviews ? (
              <a
                href="#reviews"
                className="flex items-center gap-2 text-sm hover:underline"
                data-testid="store-rating"
              >
                <Stars rating={average} label={tReviews('starsLabel', { value: average })} />
                <span className="font-semibold">{tReviews('average', { value: average })}</span>
                <span className="text-muted-foreground">
                  {tReviews('count', { count: reviews.stats.count })}
                </span>
              </a>
            ) : null}
            {store.categories.length > 0 ? (
              <ul className="flex flex-wrap gap-1" aria-label={t('categories')}>
                {store.categories.map((key) => (
                  <li key={key}>
                    <Badge tone="neutral">{category(key)}</Badge>
                  </li>
                ))}
              </ul>
            ) : null}
            {store.about ? (
              <p className="whitespace-pre-line text-sm" data-testid="store-about">
                {store.about}
              </p>
            ) : null}
          </div>
          <Link
            href={{ pathname: '/user/[id]', params: { id: store.sellerId } }}
            className={buttonVariants({ variant: 'outline' })}
          >
            {t('profile')}
          </Link>
        </div>
      </Card>

      <section aria-labelledby="store-listings" className="flex flex-col gap-3">
        <h2 id="store-listings" className="text-xl font-bold">
          {t('listings')}
        </h2>
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('noListings')}</p>
        ) : (
          <CardGrid testId="store-listings">
            {items.map((card) => (
              <li key={card.id}>
                <ListingCard card={card} locale={locale} />
              </li>
            ))}
          </CardGrid>
        )}
        {listings.ok && listings.data.nextCursor ? (
          <Link
            href={{
              pathname: '/store/[slug]',
              params: { slug },
              query: { cursor: listings.data.nextCursor },
            }}
            className={buttonVariants({ variant: 'outline', className: 'self-center' })}
          >
            {t('more')}
          </Link>
        ) : null}
      </section>
      {reviews && sellerMarket ? (
        <SellerReviews
          page={reviews}
          target={{ pathname: '/store/[slug]', params: { slug } }}
          rating={rating}
          minCount={getMarketConfig(sellerMarket).reviews.minCount}
          canReport={me !== null && me.id !== store.sellerId}
          date={date}
        />
      ) : null}
    </div>
  );
}
