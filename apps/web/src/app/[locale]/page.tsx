import { Button, buttonVariants, Card, Input } from '@argus/ui';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { AdArea, AdPopupArea } from '../../components/ads/ad-area';
import { CardGrid, ListingCard } from '../../components/listing/listing-card';
import { RecentlyViewed } from '../../components/listing/recently-viewed';
import { getPathname, Link } from '../../i18n/navigation';
import { routing } from '../../i18n/routing';
import type { ListingCard as ListingCardData, SearchResult } from '../../lib/listing-api';
import { loadPageAds } from '../../server/ads';
import { api } from '../../server/api';
import { pageContext } from '../../server/context';
import { loadCategoryTree } from '../../server/listings';
import { currentUser } from '../../server/session';

const STEPS = ['pay', 'ship', 'release'] as const;

/** Ana sayfada son eklenen ilan sayısı (iki satır). */
const LATEST_COUNT = 8;

export default async function HomePage({ params }: PageProps<'/[locale]'>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations('web.home');
  const [me, categories, latest, showcase, { market }, ads] = await Promise.all([
    currentUser(),
    loadCategoryTree(),
    api<SearchResult>(`/v1/search?sort=newest&size=${LATEST_COUNT}`, { auth: false }),
    api<{ items: readonly ListingCardData[] }>('/v1/search/showcase', { auth: false }),
    pageContext(),
    loadPageAds('home'),
  ]);
  const searchPath = getPathname({ href: '/search', locale });

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-14 px-4 py-10">
      <section className="grid gap-8 rounded-2xl bg-primary px-6 py-12 text-primary-foreground sm:px-10 lg:grid-cols-[3fr_2fr]">
        <div className="flex flex-col gap-5">
          <h1 className="text-3xl font-bold leading-tight sm:text-4xl" data-testid="hero-title">
            {t('heroTitle')}
          </h1>
          <p className="max-w-xl text-base opacity-90">{t('heroBody')}</p>
          <form
            method="get"
            action={searchPath}
            role="search"
            className="flex max-w-xl gap-2"
            data-testid="home-search"
          >
            <label htmlFor="home-q" className="sr-only">
              {t('searchLabel')}
            </label>
            <Input
              id="home-q"
              name="q"
              type="search"
              maxLength={200}
              required
              placeholder={t('searchPlaceholder')}
              className="h-11 bg-background text-foreground"
            />
            <Button type="submit" variant="trust" size="lg">
              {t('searchSubmit')}
            </Button>
          </form>
          {me ? null : (
            <div className="flex flex-wrap gap-3">
              <Link href="/register" className={buttonVariants({ variant: 'trust', size: 'lg' })}>
                {t('ctaRegister')}
              </Link>
              <Link
                href="/login"
                className={buttonVariants({
                  variant: 'outline',
                  size: 'lg',
                  className: 'border-primary-foreground/40 bg-transparent text-primary-foreground',
                })}
              >
                {t('ctaLogin')}
              </Link>
            </div>
          )}
        </div>
        <ol className="flex flex-col gap-3" aria-label={t('howTitle')}>
          {STEPS.map((step, index) => (
            <li key={step} className="flex gap-3 rounded-xl bg-primary-foreground/10 p-4">
              <span
                aria-hidden
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-trust font-bold text-trust-foreground"
              >
                {index + 1}
              </span>
              <div>
                <p className="font-semibold">{t(`steps.${step}.title`)}</p>
                <p className="text-sm opacity-90">{t(`steps.${step}.body`)}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <AdArea ads={ads} slot="HOME_TOP" />

      <section aria-labelledby="categories" className="flex flex-col gap-4">
        <h2 id="categories" className="text-2xl font-bold">
          {t('categoriesTitle')}
        </h2>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="home-categories">
          {categories.map((category) => (
            <li key={category.id}>
              {/* Dijital bölüm itemci düzenini koyu temayla izler (tasarım kararı, 1e). */}
              <Link
                href={{ pathname: '/[...path]', params: { path: [category.slug] } }}
                className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Card
                  data-theme={category.key === 'digital' ? 'dark' : undefined}
                  className="flex h-24 items-end p-4 font-semibold hover:border-primary"
                >
                  {category.name}
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {showcase.ok && showcase.data.items.length > 0 ? (
        <section aria-labelledby="showcase" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h2 id="showcase" className="text-2xl font-bold">
              {t('showcaseTitle')}
            </h2>
            <p className="text-xs text-muted-foreground">{t('showcaseNote')}</p>
          </div>
          <CardGrid testId="home-showcase">
            {showcase.data.items.map((card) => (
              <li key={card.id}>
                <ListingCard card={card} locale={locale} promoted />
              </li>
            ))}
          </CardGrid>
        </section>
      ) : null}

      <RecentlyViewed market={market} locale={locale} />

      <section aria-labelledby="latest" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 id="latest" className="text-2xl font-bold">
            {t('latestTitle')}
          </h2>
          <Link href="/search" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
            {t('latestAll')}
          </Link>
        </div>
        {latest.ok && latest.data.items.length > 0 ? (
          <CardGrid testId="home-latest">
            {latest.data.items.map((card) => (
              <li key={card.id}>
                <ListingCard card={card} locale={locale} />
              </li>
            ))}
          </CardGrid>
        ) : (
          <p className="text-sm text-muted-foreground">{t('latestEmpty')}</p>
        )}
      </section>
      <AdPopupArea ads={ads} />
    </div>
  );
}
