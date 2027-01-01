import { getMarketConfig } from '@argus/config';
import { decodeId, type Locale } from '@argus/types';
import { Alert, Badge, Button, buttonVariants, Card, cn, Input } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { StoreCouponStrip } from '../../../../components/coupons/store-coupons';
import { AwayNote } from '../../../../components/holiday/away-note';
import { FavoriteButton } from '../../../../components/listing/favorite-button';
import { CardGrid } from '../../../../components/listing/listing-card';
import { SellerReviews } from '../../../../components/reviews/seller-reviews';
import { StoreMultiBuys } from '../../../../components/multi-buy/store-multi-buys';
import { ProductCard } from '../../../../components/secondhand/product-card';
import { StoreHeader } from '../../../../components/store/store-header';
import { serverEnv } from '../../../../env';
import { getPathname, Link } from '../../../../i18n/navigation';
import { alternateLanguages, metaDescription } from '../../../../lib/listing-seo';
import { isReviewId, photosFilter, ratingFilter } from '../../../../lib/reviews';
import { PAGE_MAX } from '../../../../lib/search-url';
import { isBlocked } from '../../../../lib/standing';
import { STORE_TABS, storePageIndexed, storeTab, type PublicStore } from '../../../../lib/stores';
import { pageContext } from '../../../../server/context';
import { loadStoreCoupons } from '../../../../server/coupons';
import { loadFavoriteIds } from '../../../../server/listings';
import { loadStoreMultiBuys } from '../../../../server/multi-buy';
import { loadSellerReviews } from '../../../../server/reviews';
import { currentUser } from '../../../../server/session';
import { shareImage } from '../../../../server/share-image';
import { loadFollowing, loadPublicStore, loadStoreProducts } from '../../../../server/stores';

export async function generateMetadata({
  params,
  searchParams,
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
    ...(storePageIndexed(await searchParams) ? {} : { robots: { index: false, follow: true } }),
    ...(description ? { description } : {}),
    alternates: { canonical: url, languages: alternateLanguages(base, config.defaultLocale, path) },
    openGraph: {
      type: 'website',
      url,
      title: store.name,
      ...(description ? { description } : {}),
      locale,
      images: [
        store.logoUrl
          ? { url: store.logoUrl }
          : shareImage(market, locale, { kind: 'world', id: 'stores' }),
      ],
    },
  };
}

/**
 * Mağaza sayfası (Faz 8f, giydirme d1, ADR-0099, SSR): başlık (kapak ya da ürün kolajı, puan,
 * takip) ve sekmeler: Ürünler (mağaza içi arama), Değerlendirmeler, Hakkında. Sekme adrestedir;
 * betiksiz çalışır. Yalnızca etkin abonelikte görünür; değilse 404.
 */
export default async function StorePage({
  params,
  searchParams,
}: PageProps<'/[locale]/store/[slug]'>) {
  const { slug } = await params;
  const store = await loadPublicStore(slug);
  if (!store) notFound();
  const t = await getTranslations('web.storefront');
  const { market, locale, date } = await pageContext();
  const query = await searchParams;
  const tab = storeTab(query);
  const [me, following] = await Promise.all([
    currentUser(),
    loadFollowing({ kind: 'store', slug }),
  ]);
  const here = getPathname({ href: { pathname: '/store/[slug]', params: { slug } }, locale });
  const login = me
    ? undefined
    : `${getPathname({ href: '/login', locale })}?next=${encodeURIComponent(here)}`;

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-8" data-testid="store-page">
      <StoreHeader
        store={store}
        following={following}
        loginHref={login}
        readOnly={me !== null && (me.id === store.sellerId || me.market !== market)}
      />
      {store.awayUntil ? <AwayNote kind="seller" until={date(store.awayUntil)} /> : null}
      {tab === 'products' ? (
        <>
          <StoreMultiBuys
            sellerId={store.sellerId}
            multiBuys={store.awayUntil ? [] : await loadStoreMultiBuys(slug)}
            picked={typeof query.pick === 'string' ? query.pick : undefined}
          />
          <StoreCouponStrip coupons={await loadStoreCoupons(slug)} />
        </>
      ) : null}
      <nav aria-label={t('tabs.label')} className="border-b border-border">
        <ul className="flex gap-1 overflow-x-auto">
          {STORE_TABS.map((option) => (
            <li key={option}>
              <Link
                href={{
                  pathname: '/store/[slug]',
                  params: { slug },
                  ...(option === 'products' ? {} : { query: { tab: option } }),
                }}
                aria-current={option === tab ? 'page' : undefined}
                className={cn(
                  'block whitespace-nowrap border-b-2 px-4 py-3 text-sm font-semibold',
                  option === tab
                    ? 'border-primary text-foreground'
                    : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
                data-testid={`store-tab-${option}`}
              >
                {t(`tabs.${option}`)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {tab === 'products' ? (
        <Products store={store} query={query} loginHref={login} />
      ) : tab === 'reviews' ? (
        <Reviews store={store} query={query} />
      ) : (
        <About store={store} />
      )}
    </div>
  );
}

type Query = Awaited<PageProps<'/[locale]/store/[slug]'>['searchParams']>;

async function Products({
  store,
  query,
  loginHref,
}: {
  readonly store: PublicStore;
  readonly query: Query;
  readonly loginHref: string | undefined;
}) {
  const t = await getTranslations('web.storefront');
  const tPage = await getTranslations('web.storePage');
  const tHoliday = await getTranslations('web.holiday');
  const tSearch = await getTranslations('web.search');
  const { market, locale } = await pageContext();
  const q = (typeof query.q === 'string' ? query.q.trim().slice(0, 200) : '') || undefined;
  const number = Number(query.page);
  const page = Number.isInteger(number) && number > 1 && number <= PAGE_MAX ? number : 1;
  const result = await loadStoreProducts(store.sellerId, q, page);
  if (!result.ok) return <Alert tone="danger">{result.error.message}</Alert>;
  const { items, total, size } = result.data;
  const me = await currentUser();
  const favorites = await loadFavoriteIds(items.map((card) => card.id));
  const canFavorite = (!me || me.market === market) && !isBlocked(me?.status, 'favorite');
  const href = (target: number) => ({
    pathname: '/store/[slug]' as const,
    params: { slug: store.slug },
    query: { ...(q ? { q } : {}), ...(target > 1 ? { page: String(target) } : {}) },
  });
  const hasNext = page < PAGE_MAX && (page * size < total.value || !total.exact);

  return (
    <section aria-label={t('tabs.products')} className="flex flex-col gap-4">
      <form method="get" role="search" className="flex max-w-xl gap-2">
        <Input
          name="q"
          type="search"
          maxLength={200}
          defaultValue={q ?? ''}
          aria-label={t('search.label')}
          placeholder={t('search.label')}
          data-testid="store-search"
        />
        <Button type="submit" data-testid="store-search-submit">
          {t('search.submit')}
        </Button>
      </form>
      {q ? (
        <p className="flex flex-wrap items-center gap-3 text-sm" data-testid="store-search-result">
          {total.value === 0
            ? t('search.empty', { query: q })
            : t('search.result', { count: total.value, query: q })}
          <Link
            href={{ pathname: '/store/[slug]', params: { slug: store.slug } }}
            className="font-semibold text-primary hover:underline"
            data-testid="store-search-clear"
          >
            {t('search.clear')}
          </Link>
        </p>
      ) : null}
      {items.length === 0 ? (
        q ? null : (
          <p className="text-sm text-muted-foreground">
            {store.awayUntil ? tHoliday('storeEmpty') : tPage('noListings')}
          </p>
        )
      ) : (
        <CardGrid testId="store-listings">
          {items.map((card) => (
            <li key={card.id}>
              <ProductCard
                card={card}
                locale={locale}
                store
                action={
                  canFavorite ? (
                    <FavoriteButton
                      listingId={card.id}
                      initial={favorites.has(card.id)}
                      loginHref={loginHref}
                    />
                  ) : null
                }
              />
            </li>
          ))}
        </CardGrid>
      )}
      {page > 1 || hasNext ? (
        <nav aria-label={tSearch('pagination')} className="flex justify-center gap-2">
          {page > 1 ? (
            <Link
              href={href(page - 1)}
              rel="prev"
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              {tSearch('previous')}
            </Link>
          ) : null}
          {hasNext ? (
            <Link
              href={href(page + 1)}
              rel="next"
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              {tSearch('next')}
            </Link>
          ) : null}
        </nav>
      ) : null}
    </section>
  );
}

/** Puan ve yorumlar (Faz 8i): satıcının yorumları mağaza sayfasında da. */
async function Reviews({ store, query }: { readonly store: PublicStore; readonly query: Query }) {
  const { date } = await pageContext();
  const rating = ratingFilter(query.rating);
  const photos = photosFilter(query.photos);
  const sellerMarket = decodeId(store.sellerId)?.market;
  const [reviews, me] = await Promise.all([
    loadSellerReviews(
      store.sellerId,
      rating,
      isReviewId(query.reviews) ? query.reviews : undefined,
      photos,
    ),
    currentUser(),
  ]);
  if (!reviews || !sellerMarket) return null;
  return (
    <SellerReviews
      page={reviews}
      target={{ pathname: '/store/[slug]', params: { slug: store.slug } }}
      baseQuery={{ tab: 'reviews' }}
      rating={rating}
      photos={photos}
      minCount={getMarketConfig(sellerMarket).reviews.minCount}
      canReport={me !== null && me.id !== store.sellerId}
      date={date}
    />
  );
}

async function About({ store }: { readonly store: PublicStore }) {
  const t = await getTranslations('web.storefront');
  const tPage = await getTranslations('web.storePage');
  const tCategories = await getTranslations('web.store.categories');
  const { date } = await pageContext();
  const facts = [
    { label: t('about.city'), value: store.city },
    { label: t('about.since'), value: date(store.since) },
    { label: t('about.speed'), value: store.fast ? t('fast') : null },
  ].filter((fact) => fact.value);
  return (
    <Card className="flex flex-col gap-5">
      <h2 className="text-xl font-bold">{t('about.title')}</h2>
      {store.about ? (
        <p
          className="max-w-3xl whitespace-pre-line break-words leading-relaxed"
          data-testid="store-about"
        >
          {store.about}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">{t('about.none')}</p>
      )}
      <dl className="grid gap-3 sm:grid-cols-3">
        {facts.map((fact) => (
          <div key={fact.label} className="rounded-lg bg-muted/60 p-3">
            <dt className="text-xs text-muted-foreground">{fact.label}</dt>
            <dd className="font-semibold">{fact.value}</dd>
          </div>
        ))}
      </dl>
      {store.categories.length > 0 ? (
        <ul className="flex flex-wrap gap-1" aria-label={tPage('categories')}>
          {store.categories.map((key) => (
            <li key={key}>
              <Badge tone="neutral">{tCategories.has(key) ? tCategories(key) : key}</Badge>
            </li>
          ))}
        </ul>
      ) : null}
      <Link
        href={{ pathname: '/user/[id]', params: { id: store.sellerId } }}
        className={buttonVariants({ variant: 'outline', className: 'self-start' })}
      >
        {tPage('profile')}
      </Link>
    </Card>
  );
}
