import { WORLD_IDS } from '@argus/config';
import { formatCount } from '@argus/i18n';
import { buttonVariants, cn } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { DealCard } from '../../../components/deals/deal-card';
import { Glyph } from '../../../components/world/glyph';
import { serverEnv } from '../../../env';
import { getPathname, Link } from '../../../i18n/navigation';
import {
  dealsApiPath,
  dealsQuery,
  dealsState,
  lastDealsPage,
  splitDeals,
  type DealsResult,
  type DealsState,
} from '../../../lib/deals';
import { alternateLanguages } from '../../../lib/listing-seo';
import { pageContext } from '../../../server/context';
import { cachedPublic, PUBLIC_TTL } from '../../../server/public-cache';
import { shareImage } from '../../../server/share-image';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.deals');
  const { market, locale, config } = await pageContext();
  const { days } = config.listing.weeklyDeals;
  const base = serverEnv().siteUrls[market];
  const path = (l: typeof locale) => getPathname({ href: '/deals', locale: l });
  return {
    title: t('title'),
    description: t('lead', { days }),
    alternates: {
      canonical: `${base}${path(locale)}`,
      languages: alternateLanguages(base, config.defaultLocale, path),
    },
    openGraph: { type: 'website', images: [shareImage(market, locale, { kind: 'deals' })] },
  };
}

const TAB =
  'inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full border px-4 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

/**
 * Haftanın fırsatları (rakip farkı 3, ADR-0131): bütün dünyalarda bu hafta fiyatı gerçekten düşen
 * ilanlar, en büyük düşüş başta. Geri sayım yoktur: indirimin bitiş anı bilinmez, uydurulmaz.
 */
export default async function DealsPage({ searchParams }: PageProps<'/[locale]/deals'>) {
  const { locale, config } = await pageContext();
  const { weeklyDeals } = config.listing;
  if (!weeklyDeals.enabled) notFound();
  const state = dealsState(await searchParams);
  const [t, tWorlds, tSearch, result] = await Promise.all([
    getTranslations('web.deals'),
    getTranslations('web.worlds'),
    getTranslations('web.search'),
    cachedPublic<DealsResult>(dealsApiPath(state), PUBLIC_TTL.discovery),
  ]);
  const deals = result.ok ? result.data : null;
  const { podium, rest } = splitDeals(deals?.items ?? [], state.page);
  const tabs = [
    { world: null, name: t('all'), count: null },
    ...WORLD_IDS.map((id) => ({
      world: id,
      name: tWorlds(`${id}.name`),
      count: deals?.worlds[id] ?? 0,
    })).filter((tab) => tab.count > 0 || tab.world === state.world),
  ];
  const last = lastDealsPage(deals?.total ?? 0);
  const href = (next: DealsState) => ({ pathname: '/deals' as const, query: dealsQuery(next) });

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-8 px-4 py-8 sm:py-10">
      <section className="deals-hero relative isolate flex items-center justify-between gap-6 overflow-hidden rounded-3xl px-6 py-9 text-white sm:px-10 sm:py-12">
        <div className="flex max-w-2xl flex-col gap-3">
          <h1
            className="text-balance text-4xl font-black leading-none tracking-tight sm:text-5xl"
            data-testid="deals-title"
          >
            {t('title')}
          </h1>
          <p className="text-pretty sm:text-lg">{t('lead', { days: weeklyDeals.days })}</p>
        </div>
        {deals?.best ? (
          <p className="deals-swing" data-testid="deals-best">
            <span className="text-xs font-semibold sm:text-sm">{t('best')}</span>
            <strong className="text-4xl font-black tabular-nums leading-none sm:text-6xl">
              {t('percent', { percent: deals.best })}
            </strong>
          </p>
        ) : null}
      </section>

      <nav aria-label={t('tabs')} className="-mx-4 overflow-x-auto px-4 pb-1">
        <ul className="flex gap-2" data-testid="deals-tabs">
          {tabs.map(({ world, name, count }) => {
            const current = world === state.world;
            return (
              <li key={world ?? 'all'}>
                <Link
                  href={href({ world, page: 1 })}
                  aria-current={current ? 'page' : undefined}
                  className={cn(
                    TAB,
                    current
                      ? 'border-foreground bg-foreground text-background'
                      : 'border-border bg-card hover:border-foreground',
                  )}
                  data-world={world ?? 'all'}
                >
                  {name}
                  {count === null ? null : (
                    <span className="tabular-nums">{formatCount(count, locale)}</span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {!deals || deals.items.length === 0 ? (
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-border bg-card px-6 py-14 text-center">
          <Glyph name="tag" className="size-10 text-muted-foreground" />
          <p className="max-w-md" data-testid="deals-empty">
            {deals ? t('empty') : t('unavailable')}
          </p>
          <Link href="/search" className={buttonVariants({ variant: 'outline' })}>
            {t('browse')}
          </Link>
        </div>
      ) : (
        <>
          {podium.length > 0 ? (
            <section aria-labelledby="deals-top" className="flex flex-col gap-4">
              <h2 id="deals-top" className="text-2xl font-bold">
                {t('topTitle')}
              </h2>
              <ol
                className="grid grid-cols-2 gap-3 sm:gap-4 lg:h-[34rem] lg:grid-cols-[1.35fr_1fr] lg:grid-rows-2"
                data-testid="deals-podium"
              >
                {podium.map((card, i) => (
                  <li
                    key={card.id}
                    className={cn('min-h-0', i === 0 && 'col-span-2 lg:col-span-1 lg:row-span-2')}
                  >
                    <DealCard card={card} locale={locale} layout={i === 0 ? 'lead' : 'wide'} />
                  </li>
                ))}
              </ol>
            </section>
          ) : null}
          <section aria-labelledby="deals-rest" className="flex flex-col gap-4">
            <h2 id="deals-rest" className={podium.length > 0 ? 'text-2xl font-bold' : 'sr-only'}>
              {t('restTitle')}
            </h2>
            <ul
              className="grid auto-rows-fr grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
              data-testid="deals-grid"
            >
              {rest.map((card) => (
                <li key={card.id}>
                  <DealCard card={card} locale={locale} />
                </li>
              ))}
            </ul>
          </section>
          {last > 1 ? (
            <nav
              aria-label={tSearch('pagination')}
              className="flex items-center justify-center gap-4 text-sm"
            >
              {state.page > 1 ? (
                <Link
                  href={href({ ...state, page: state.page - 1 })}
                  rel="prev"
                  className={buttonVariants({ variant: 'outline', size: 'sm' })}
                >
                  {tSearch('previous')}
                </Link>
              ) : null}
              <span>{tSearch('page', { page: state.page })}</span>
              {state.page < last ? (
                <Link
                  href={href({ ...state, page: state.page + 1 })}
                  rel="next"
                  className={buttonVariants({ variant: 'outline', size: 'sm' })}
                >
                  {tSearch('next')}
                </Link>
              ) : null}
            </nav>
          ) : null}
        </>
      )}

      <aside className="flex items-start gap-3 rounded-2xl bg-muted p-5 text-sm">
        <Glyph name="shield" className="size-6 shrink-0 text-trust" />
        <div className="flex flex-col gap-1">
          <h2 className="font-bold">{t('howTitle')}</h2>
          <p>
            {t('how', {
              days: config.stores.priceDrop.referenceDays,
              held: config.stores.priceDrop.minHeldDays,
            })}
          </p>
        </div>
      </aside>
    </div>
  );
}
