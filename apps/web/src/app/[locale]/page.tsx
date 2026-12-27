import { WORLD_COOKIE, worldFromCookie, WORLDS, type WorldConfig } from '@argus/config';
import { buttonVariants, Card } from '@argus/ui';
import type { Metadata } from 'next';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { AdArea, AdPopupArea, AdRails } from '../../components/ads/ad-area';
import { CardGrid, ListingCard } from '../../components/listing/listing-card';
import { RecentlyViewed } from '../../components/listing/recently-viewed';
import { SearchBox } from '../../components/search-box';
import { Glyph } from '../../components/world/glyph';
import { WorldChooser, type WorldChoice } from '../../components/world/world-chooser';
import { getPathname, Link } from '../../i18n/navigation';
import { routing } from '../../i18n/routing';
import type {
  CategoryNode,
  ListingCard as ListingCardData,
  SearchResult,
} from '../../lib/listing-api';
import { alternateLanguages } from '../../lib/listing-seo';
import { worldCounts } from '../../lib/worlds';
import { serverEnv } from '../../env';
import { loadPageAds } from '../../server/ads';
import { api } from '../../server/api';
import { pageContext } from '../../server/context';
import { cachedPublic, PUBLIC_TTL } from '../../server/public-cache';
import { loadCategoryTree } from '../../server/listings';
import { currentUser } from '../../server/session';

const STEPS = ['pay', 'ship', 'release'] as const;

/** Ana sayfada son eklenen ilan sayısı (iki satır). */
const LATEST_COUNT = 8;
/** Yatay kayan popüler şeridindeki ilan sayısı. */
const POPULAR_COUNT = 12;
/** Dünya panelinin kayan şeridindeki kapak sayısı. */
const COVER_COUNT = 6;

/** Keşif okumaları kısa süre önbellekte (herkese açık, oturumdan bağımsız). */
const search = (query: string) =>
  cachedPublic<SearchResult>(`/v1/search?${query}`, PUBLIC_TTL.discovery);

/** Dünyanın kapak ilanları: mağaza dünyası mağaza ilanlarından, diğerleri şerit kökünden. */
function coverQuery(world: WorldConfig, tree: readonly CategoryNode[]): string | null {
  if (world.storesOnly) return `store=true&sort=newest&size=${COVER_COUNT}`;
  const root = tree.find((c) => c.key === world.stripRoot);
  return root ? `category=${root.id}&sort=newest&size=${COVER_COUNT}` : null;
}

/** `?sec=1` ve dünya yönlendirmesi olmadan tek adres. */
export async function generateMetadata({ params }: PageProps<'/[locale]'>): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const { market, config } = await pageContext();
  const base = serverEnv().siteUrls[market];
  const path = (l: typeof locale) => getPathname({ href: '/', locale: l });
  return {
    alternates: {
      canonical: `${base}${path(locale)}`,
      languages: alternateLanguages(base, config.defaultLocale, path),
    },
  };
}

/**
 * Ana sayfa (giydirme a, ADR-0094). İlk ziyarette dünya seçimi; seçilen dünya çerezde durur ve
 * sonraki ziyaretler doğrudan o dünyaya gider. Logo `?sec=1` ile seçime döner. Aşağıda kategoriler,
 * popüler, vitrin ve son eklenen ilanlar kategoriden bağımsız listelenir.
 */
export default async function HomePage({ params, searchParams }: PageProps<'/[locale]'>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const { sec } = await searchParams;
  const remembered = worldFromCookie((await cookies()).get(WORLD_COOKIE)?.value);
  if (sec === undefined && remembered) {
    redirect(
      getPathname({
        href: { pathname: '/explore/[world]', params: { world: remembered.slugs[locale] } },
        locale,
      }),
    );
  }

  const t = await getTranslations('web.home');
  const tWorlds = await getTranslations('web.worlds');
  const tree = await loadCategoryTree();
  const coverQueries = WORLDS.map((world) => coverQuery(world, tree));
  const [me, counts, stores, popular, latest, showcase, { market }, ads, ...covers] =
    await Promise.all([
      currentUser(),
      search('size=1'),
      search('store=true&size=1'),
      search(`sort=popular&size=${POPULAR_COUNT}`),
      search(`sort=newest&size=${LATEST_COUNT}`),
      api<{ items: readonly ListingCardData[] }>('/v1/search/showcase', { auth: false }),
      pageContext(),
      loadPageAds('home'),
      ...coverQueries.map((query) => (query ? search(query) : Promise.resolve(null))),
    ]);
  const searchPath = getPathname({ href: '/search', locale });
  const facets = counts.ok ? counts.data.facets.categories : [];
  const perWorld = worldCounts(facets, tree, stores.ok ? stores.data.total.value : 0);
  const countOf = new Map(facets.map((c) => [c.id, c.count]));
  const choices: WorldChoice[] = WORLDS.map((world, i) => {
    const result = covers[i];
    return {
      config: world,
      slug: world.slugs[locale],
      name: tWorlds(`${world.id}.name`),
      tagline: tWorlds(`${world.id}.tagline`),
      countLabel: tWorlds('count', { count: perWorld[world.id] }),
      covers:
        result && result.ok
          ? result.data.items.flatMap((card) => (card.cover ? [card.cover] : []))
          : [],
    };
  });

  return (
    <AdRails ads={ads} place="home">
      <div className="mx-auto flex max-w-7xl flex-col gap-12 px-4 py-8 sm:py-10">
        <AdArea ads={ads} slot="HOME_TOP" />

        <section className="flex flex-col gap-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="flex max-w-2xl flex-col gap-2">
              <h1
                className="text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl"
                data-testid="hero-title"
              >
                {t('choose.title')}
              </h1>
              <p className="text-muted-foreground">{t('choose.body')}</p>
            </div>
            <SearchBox action={searchPath} place="home" className="w-full max-w-xl" />
          </div>
          <WorldChooser worlds={choices} label={t('choose.label')} />
        </section>

        <section aria-labelledby="categories" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h2 id="categories" className="text-2xl font-bold">
              {t('categoriesTitle')}
            </h2>
            <p className="text-xs text-muted-foreground">{t('categoriesNote')}</p>
          </div>
          <ul
            className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6"
            data-testid="home-categories"
          >
            {tree.map((category) => (
              <li key={category.id}>
                <Link
                  href={{ pathname: '/[...path]', params: { path: [category.slug] } }}
                  className="group block h-full rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {/* Dijital bölüm itemci düzenini koyu temayla izler (tasarım kararı, 1e). */}
                  <Card
                    data-theme={category.key === 'digital' ? 'dark' : undefined}
                    className="flex h-full flex-col gap-3 rounded-2xl p-4 transition duration-200 group-hover:-translate-y-1 group-hover:border-primary group-hover:shadow-lg"
                  >
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary transition group-hover:bg-primary group-hover:text-primary-foreground">
                      <Glyph name={category.icon} className="h-5 w-5" />
                    </span>
                    <span className="flex flex-col">
                      <span className="hyphens-auto text-balance break-words font-semibold leading-snug">
                        {category.name}
                      </span>
                      <span className="text-xs tabular-nums text-muted-foreground">
                        {tWorlds('count', { count: countOf.get(category.id) ?? 0 })}
                      </span>
                    </span>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        {popular.ok && popular.data.items.length > 0 ? (
          <section aria-labelledby="popular" className="flex flex-col gap-4">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <h2 id="popular" className="text-2xl font-bold">
                {t('popularTitle')}
              </h2>
              <p className="mr-auto text-xs text-muted-foreground">{t('popularNote')}</p>
              <Link
                href={{ pathname: '/search', query: { sort: 'popular' } }}
                className={buttonVariants({ variant: 'ghost', size: 'sm' })}
                data-testid="home-popular-all"
              >
                {t('latestAll')}
              </Link>
            </div>
            <ul
              className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth px-4 pb-4 pt-2"
              data-testid="home-popular"
            >
              {popular.data.items.map((card) => (
                <li key={card.id} className="flex w-48 shrink-0 snap-start sm:w-56">
                  <ListingCard card={card} locale={locale} />
                </li>
              ))}
            </ul>
          </section>
        ) : null}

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

        <RecentlyViewed market={market} locale={locale} />

        <section
          aria-labelledby="how"
          className="grid gap-6 rounded-3xl border border-border bg-card px-6 py-10 sm:px-10 lg:grid-cols-[2fr_3fr]"
        >
          <div className="flex flex-col gap-4">
            <h2 id="how" className="text-2xl font-extrabold">
              {t('howTitle')}
            </h2>
            <p className="text-sm text-muted-foreground">{t('heroBody')}</p>
            {me ? null : (
              <div className="flex flex-wrap gap-3">
                <Link href="/register" className={buttonVariants({ size: 'lg' })}>
                  {t('ctaRegister')}
                </Link>
                <Link href="/login" className={buttonVariants({ variant: 'outline', size: 'lg' })}>
                  {t('ctaLogin')}
                </Link>
              </div>
            )}
          </div>
          <ol className="grid gap-3 sm:grid-cols-3">
            {STEPS.map((step, index) => (
              <li
                key={step}
                className="flex flex-col gap-2 rounded-2xl bg-muted/60 p-4 ring-1 ring-border"
              >
                <span
                  aria-hidden
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-primary font-bold text-primary-foreground"
                >
                  {index + 1}
                </span>
                <p className="font-semibold">{t(`steps.${step}.title`)}</p>
                <p className="text-sm text-muted-foreground">{t(`steps.${step}.body`)}</p>
              </li>
            ))}
          </ol>
        </section>
        <AdPopupArea ads={ads} />
      </div>
    </AdRails>
  );
}
