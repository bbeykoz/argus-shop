import { formatCount } from '@argus/i18n';
import { buttonVariants, cn } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { RequestNote } from '../../../components/buy-requests/request-note';
import { Glyph } from '../../../components/world/glyph';
import { serverEnv } from '../../../env';
import { getPathname, Link } from '../../../i18n/navigation';
import {
  daysLeft,
  requestListQuery,
  requestListState,
  type RequestListState,
} from '../../../lib/buy-requests';
import { alternateLanguages } from '../../../lib/listing-seo';
import { loadBuyRequests } from '../../../server/buy-requests';
import { pageContext } from '../../../server/context';
import { loadCategoryTree } from '../../../server/listings';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.buyRequests');
  const { market, locale, config } = await pageContext();
  const base = serverEnv().siteUrls[market];
  const path = (l: typeof locale) => getPathname({ href: '/wanted', locale: l });
  return {
    title: t('title'),
    description: t('metaDescription'),
    alternates: {
      canonical: `${base}${path(locale)}`,
      languages: alternateLanguages(base, config.defaultLocale, path),
    },
  };
}

const TAB =
  'inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full border px-4 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
const STEPS = ['write', 'offers', 'pay'] as const;
/** Panoya asılan kâğıt sayısı. */
const HERO_NOTES = 3;

/**
 * Alım ilanları (rakip farkı 6, ADR-0134): alıcıların aradıkları bir panoda. Panodaki kâğıtlar
 * listenin ilk üçüdür; süs olduklarından bağlantı taşımaz ve ekran okuyucudan gizlidir.
 */
export default async function WantedPage({ searchParams }: PageProps<'/[locale]/wanted'>) {
  const { locale, config } = await pageContext();
  if (!config.buyRequests.enabled) notFound();
  const tree = await loadCategoryTree();
  const state = requestListState(await searchParams, tree);
  const [t, tSearch, result] = await Promise.all([
    getTranslations('web.buyRequests'),
    getTranslations('web.search'),
    loadBuyRequests(state),
  ]);
  const page = result.ok ? result.data : null;
  const now = Date.now();
  const href = (next: RequestListState) => ({
    pathname: '/wanted' as const,
    query: requestListQuery(next),
  });
  const tabs = [
    { root: null, name: t('all'), count: null },
    ...tree
      .map((root) => ({ root, name: root.name, count: page?.roots[root.id] ?? 0 }))
      .filter((tab) => tab.count > 0 || tab.root.id === state.root?.id),
  ];
  const hung = (page?.items ?? []).slice(0, HERO_NOTES);

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-8 px-4 py-8 sm:py-10">
      <section className="want-board relative isolate grid items-center gap-8 overflow-hidden rounded-3xl px-6 py-9 text-white sm:px-10 sm:py-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="flex flex-col items-start gap-4">
          <h1
            className="text-balance text-4xl font-black leading-none tracking-tight sm:text-5xl"
            data-testid="wanted-title"
          >
            {t('title')}
          </h1>
          <p className="max-w-md text-pretty sm:text-lg">{t('lead')}</p>
          <Link
            href="/wanted/new"
            rel="nofollow"
            className={buttonVariants({ size: 'lg' })}
            data-testid="wanted-create"
          >
            {t('create')}
          </Link>
        </div>
        {hung.length === HERO_NOTES ? (
          <div aria-hidden className="want-hung hidden lg:flex">
            {hung.map((card) => (
              <div key={card.id} className="want-hung-note">
                <RequestNote
                  card={{ ...card, id: undefined }}
                  left={daysLeft(card.expiresAt, now)}
                  locale={locale}
                />
              </div>
            ))}
          </div>
        ) : null}
      </section>

      <section aria-labelledby="wanted-steps" className="flex flex-col gap-4">
        <h2 id="wanted-steps" className="sr-only">
          {t('steps.title')}
        </h2>
        <ol className="grid gap-5 sm:grid-cols-3">
          {STEPS.map((step, i) => (
            <li key={step} className="flex items-start gap-3">
              <span
                aria-hidden
                className="grid size-9 shrink-0 place-items-center rounded-full bg-foreground font-black text-background"
              >
                {i + 1}
              </span>
              <span className="flex flex-col">
                <span className="font-bold">{t(`steps.${step}.title`)}</span>
                <span className="text-sm text-muted-foreground">{t(`steps.${step}.text`)}</span>
              </span>
            </li>
          ))}
        </ol>
      </section>

      <nav aria-label={t('tabs')} className="-mx-4 overflow-x-auto px-4 pb-1">
        <ul className="flex gap-2" data-testid="wanted-tabs">
          {tabs.map(({ root, name, count }) => {
            const current = root?.id === state.root?.id;
            return (
              <li key={root?.id ?? 'all'}>
                <Link
                  href={href({ root, page: 1 })}
                  aria-current={current ? 'page' : undefined}
                  className={cn(
                    TAB,
                    current
                      ? 'border-foreground bg-foreground text-background'
                      : 'border-border bg-card hover:border-foreground',
                  )}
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

      {!page || page.items.length === 0 ? (
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-border bg-card px-6 py-14 text-center">
          <Glyph name="search" className="size-10 text-muted-foreground" />
          <p className="max-w-md" data-testid="wanted-empty">
            {page ? t('empty') : t('unavailable')}
          </p>
        </div>
      ) : (
        <ul
          className="grid auto-rows-fr gap-x-5 gap-y-7 min-[26rem]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4"
          data-testid="wanted-grid"
        >
          {page.items.map((card) => (
            <li key={card.id} className="flex">
              <RequestNote card={card} left={daysLeft(card.expiresAt, now)} locale={locale} />
            </li>
          ))}
        </ul>
      )}
      {state.page > 1 || page?.nextPage ? (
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
          {page?.nextPage ? (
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
    </div>
  );
}
