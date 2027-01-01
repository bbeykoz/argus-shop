import { formatCount } from '@argus/i18n';
import type { Locale, Market } from '@argus/types';
import { buttonVariants } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import type { ListingCard, SearchResult } from '../../lib/listing-api';
import { looserSearches } from '../../lib/looser-search';
import { apiQuery, type SearchState } from '../../lib/search-url';
import { cachedPublic, PUBLIC_TTL } from '../../server/public-cache';
import { RecentlyViewed } from '../listing/recently-viewed';
import { ScrollRail } from '../scroll-rail';
import { TrendSearches } from '../trend-searches';

/** Öneri satırındaki kart sayısı. */
const COUNT = 8;

async function read(state: SearchState): Promise<SearchResult | null> {
  const result = await cachedPublic<SearchResult>(
    `/v1/search?${apiQuery(state, COUNT)}`,
    PUBLIC_TTL.discovery,
  );
  return result.ok && result.data.items.length > 0 ? result.data : null;
}

/**
 * Sonuçsuz arama (göze çarpanlar 7): boş sayfa yerine en yakın sonuçlar (süzgeçsiz ya da tek
 * kelimeyle), aynı yerin popüler ilanları ve ziyaretçinin son gezdikleri.
 */
export async function EmptySuggestions({
  state,
  hrefFor,
  locale,
  market,
  renderCard,
}: {
  readonly state: SearchState;
  readonly hrefFor: (state: SearchState) => string;
  readonly locale: Locale;
  readonly market: Market;
  readonly renderCard: (card: ListingCard) => ReactNode;
}) {
  const t = await getTranslations('web.search.suggest');
  const tHome = await getTranslations('web.home');
  const tStart = await getTranslations('web.nav.start');
  const looser = looserSearches(state);
  const popularIn: SearchState = {
    ...(state.categoryId ? { categoryId: state.categoryId } : {}),
    ...(state.store ? { store: true as const } : {}),
    sort: 'popular',
    attributes: {},
  };
  const [trends, popular, ...answers] = await Promise.all([
    cachedPublic<{ items: string[] }>('/v1/search-trends', PUBLIC_TTL.searchStart),
    read(popularIn),
    ...looser.map(read),
  ]);
  const index = answers.findIndex((answer) => answer !== null);
  const near = index < 0 ? null : { state: looser[index]!, result: answers[index]! };
  const shown = new Set(near?.result.items.map((card) => card.id));
  const liked = (popular?.items ?? []).filter((card) => !shown.has(card.id));
  const nearTitle = !near
    ? null
    : near.state.q && near.state.q !== state.q
      ? t('nearWord', { word: near.state.q })
      : t('nearFilters');

  return (
    <div className="flex flex-col gap-10 text-left">
      <TrendSearches
        title={tStart('trends')}
        items={trends.ok ? trends.data.items : []}
        className="mx-auto max-w-3xl"
      />
      {near ? (
        <Row
          id="search-near"
          title={nearTitle!}
          href={hrefFor(near.state)}
          link={t('all', { count: formatCount(near.result.total.value, locale) })}
          cards={near.result.items}
          renderCard={renderCard}
        />
      ) : null}
      {liked.length > 0 ? (
        <Row
          id="search-popular"
          title={tHome('popularTitle')}
          href={hrefFor(popularIn)}
          link={tHome('latestAll')}
          cards={liked}
          renderCard={renderCard}
        />
      ) : null}
      <RecentlyViewed market={market} locale={locale} />
    </div>
  );
}

function Row({
  id,
  title,
  href,
  link,
  cards,
  renderCard,
}: {
  readonly id: string;
  readonly title: string;
  readonly href: string;
  readonly link: string;
  readonly cards: readonly ListingCard[];
  readonly renderCard: (card: ListingCard) => ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 id={id} className="text-xl font-bold">
          {title}
        </h2>
        <a href={href} className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
          {link}
        </a>
      </div>
      <ScrollRail className="snap-mandatory gap-3 pb-4 pt-2" testId={id}>
        {cards.map((card) => (
          <li key={card.id} className="flex w-44 shrink-0 snap-start sm:w-52 [&>*]:w-full">
            {renderCard(card)}
          </li>
        ))}
      </ScrollRail>
    </section>
  );
}
