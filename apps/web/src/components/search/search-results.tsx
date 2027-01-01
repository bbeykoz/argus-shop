import { getMarketConfig } from '@argus/config';
import { formatCount, formatNumber } from '@argus/i18n';
import type { Locale, Market } from '@argus/types';
import { Alert, buttonVariants, cn } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import type { ApiResult } from '../../server/api';
import type { ListingCard as Card, SearchResult } from '../../lib/listing-api';
import { defaultView, PAGE_MAX, VIEWS, type SearchState } from '../../lib/search-url';
import { visibleColumns } from '../../lib/table-cells';
import { RequestTeaser } from '../buy-requests/requests-rail';
import { CardGrid, ListingCard } from '../listing/listing-card';
import { CompareToggle } from '../compare/compare-toggle';
import { CompareTray } from '../compare/compare-tray';
import { DenseGrid } from './dense-grid';
import { EmptySuggestions } from './empty-suggestions';
import { loadMapView } from '../../server/search';
import { MapView } from './map-view';
import { SortMenu } from './sort-menu';
import { ListingTable } from './listing-table';
import { GameCard } from '../games/game-card';
import { ProductCard } from '../secondhand/product-card';

/** Sayfa numaralarında geçerli sayfanın iki yanında bu kadar numara. */
const PAGE_WINDOW = 2;

/**
 * Arama sonuçları: toplam, görünüm (galeri/liste), sorgu yorumu, kartlar, sayfalar. Bağlantılar
 * `hrefFor` ile durumdan üretilir; kategori ve arama sayfası kendi adresini verir.
 */
export async function SearchResults({
  result,
  state,
  hrefFor,
  locale,
  market,
  timeZone,
  action,
  productCards = false,
  storeCards = false,
  gameCards = false,
}: {
  readonly result: ApiResult<SearchResult>;
  readonly state: SearchState;
  readonly hrefFor: (state: SearchState) => string;
  readonly locale: Locale;
  /** Karşılaştırma listesi market başına ayrı (giydirme b1). */
  readonly market: Market;
  /** Tablo görünümündeki ilan tarihi için market saat dilimi. */
  readonly timeZone: string;
  /** Kartın köşesindeki düğme (favori). */
  readonly action?: (card: Card) => ReactNode;
  /** Galeri görünümünde ürün kartı (ızgara şablonlu dünya; giydirme c). */
  readonly productCards?: boolean;
  /** Mağaza aramasında mağaza kartı (giydirme d1); `productCards` ile birlikte. */
  readonly storeCards?: boolean;
  /** Dijital bölümde oyun kartı (giydirme e2). */
  readonly gameCards?: boolean;
}) {
  const t = await getTranslations('web.search');
  if (!result.ok) return <Alert tone="danger">{result.error.message}</Alert>;
  const { total, items, interpreted } = result.data;
  const promoted = result.data.promoted ?? [];
  const columns = result.data.columns ?? [];
  // Tablo ve harita yalnızca sütunu olan kategoride (vasıta, emlak); başka yerde galeriye düşer.
  const views = VIEWS.filter(
    (option) => (option !== 'table' && option !== 'map') || columns.length > 0,
  );
  const view = state.view && views.includes(state.view) ? state.view : defaultView(columns);
  const compare =
    columns.length > 0
      ? (card: Card) => (
          <CompareToggle
            market={market}
            item={{
              id: card.id,
              slug: card.slug,
              title: card.title,
              price: card.price,
              cover: card.cover,
              place: card.place,
              summary: card.summary ?? {},
              columns,
            }}
          />
        )
      : undefined;
  // Sonuçsuz aramanın öneri kartı; bölümün kendi kart türüyle.
  const suggested = (card: Card) =>
    gameCards ? (
      <GameCard card={card} locale={locale} />
    ) : productCards ? (
      <ProductCard card={card} locale={locale} store={storeCards} />
    ) : (
      <ListingCard card={card} locale={locale} />
    );
  const { page: _page, ...firstPage } = state;
  const page = state.page ?? 1;
  const lastPage = Math.min(PAGE_MAX, Math.max(1, Math.ceil(total.value / result.data.size)));
  const map =
    // İlansız alanda da harita açık kalır: kişi yeniden çizebilir.
    view === 'map' && (items.length > 0 || state.drawn)
      ? await loadMapView(state, interpreted?.placeId)
      : null;
  // Harita ilan yerine ilçe listelerken sayfa numarası olmaz.
  const paged = !map || (map.ok && map.side.kind === 'listings');
  const hasNext = page < lastPage || (!total.exact && page < PAGE_MAX);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium" data-testid="search-total">
          {total.exact
            ? t('total', { count: total.value })
            : t('totalMore', { count: formatCount(total.value, locale) })}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {/* Oyun sayfasının kendi sıralama sekmeleri vardır. */}
          {items.length > 0 && !gameCards ? <SortMenu state={state} hrefFor={hrefFor} /> : null}
          <nav aria-label={t('views.label')} className="flex gap-1">
            {views.map((option) => (
              <a
                key={option}
                href={hrefFor({ ...firstPage, view: option })}
                aria-current={option === view ? 'true' : undefined}
                className={buttonVariants({
                  variant: option === view ? 'outline' : 'ghost',
                  size: 'sm',
                })}
                data-testid={`view-${option}`}
              >
                {t(`views.${option}`)}
              </a>
            ))}
          </nav>
        </div>
      </div>

      {interpreted ? (
        <Alert tone="info" data-testid="search-interpreted">
          <span>{t('interpreted', { place: interpreted.place.join(', ') })} </span>
          <a href={hrefFor({ ...firstPage, interpret: false })} className="font-medium underline">
            {t('interpretedRemove')}
          </a>
        </Alert>
      ) : null}

      {promoted.length > 0 ? (
        <section
          aria-labelledby="promoted-title"
          className="flex flex-col gap-2 rounded-xl bg-accent-muted/40 p-3"
          data-testid="search-promoted"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-1">
            <h2 id="promoted-title" className="text-sm font-semibold">
              {t('promoted.title')}
            </h2>
            <p className="text-xs text-muted-foreground">{t('promoted.note')}</p>
          </div>
          <CardGrid>
            {promoted.map((card) => (
              <li key={card.id}>
                {gameCards ? (
                  <GameCard card={card} locale={locale} promoted="top" action={action?.(card)} />
                ) : productCards ? (
                  <ProductCard
                    card={card}
                    locale={locale}
                    promoted
                    store={storeCards}
                    action={action?.(card)}
                  />
                ) : (
                  <ListingCard card={card} locale={locale} promoted action={action?.(card)} />
                )}
              </li>
            ))}
          </CardGrid>
        </section>
      ) : null}

      {items.length === 0 && !map ? (
        <div className="flex flex-col gap-10 py-8">
          <div className="text-center" data-testid="no-results">
            <p className="text-lg font-semibold">{t(state.like ? 'photoEmpty' : 'empty')}</p>
            <p className="text-sm text-muted-foreground">
              {t(state.like ? 'photoEmptyHint' : 'emptyHint')}
            </p>
            {getMarketConfig(market).buyRequests.enabled ? (
              <RequestTeaser categoryId={state.categoryId} />
            ) : null}
          </div>
          <EmptySuggestions
            state={state}
            hrefFor={hrefFor}
            locale={locale}
            market={market}
            renderCard={suggested}
          />
        </div>
      ) : map ? (
        <MapView result={result.data} data={map} state={state} hrefFor={hrefFor} locale={locale} />
      ) : view === 'table' ? (
        <ListingTable
          items={items}
          columns={visibleColumns(columns, state.attributes)}
          locale={locale}
          timeZone={timeZone}
          action={action}
          compare={compare}
        />
      ) : columns.length > 0 && view === 'gallery' ? (
        <DenseGrid items={items} locale={locale} action={action} compare={compare} />
      ) : view === 'list' ? (
        <ul className="flex flex-col gap-3" data-testid="search-results">
          {items.map((card) => (
            <li key={card.id}>
              <ListingCard card={card} locale={locale} layout="row" action={action?.(card)} />
            </li>
          ))}
        </ul>
      ) : (
        <CardGrid testId="search-results">
          {items.map((card) => (
            <li key={card.id}>
              {gameCards ? (
                <GameCard card={card} locale={locale} action={action?.(card)} />
              ) : productCards ? (
                <ProductCard
                  card={card}
                  locale={locale}
                  store={storeCards}
                  action={action?.(card)}
                />
              ) : (
                <ListingCard card={card} locale={locale} action={action?.(card)} />
              )}
            </li>
          ))}
        </CardGrid>
      )}

      {paged && (page > 1 || hasNext) ? (
        <nav
          aria-label={t('pagination')}
          className="flex flex-wrap items-center justify-center gap-1"
        >
          {page > 1 ? (
            <a
              href={hrefFor({ ...state, page: page - 1 })}
              rel="prev"
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              {t('previous')}
            </a>
          ) : null}
          {pageNumbers(page, lastPage).map((number) => (
            <a
              key={number}
              href={hrefFor({ ...state, page: number })}
              aria-current={number === page ? 'page' : undefined}
              aria-label={t('page', { page: number })}
              className={cn(
                buttonVariants({ variant: number === page ? 'default' : 'ghost', size: 'sm' }),
                'min-w-9',
              )}
            >
              {formatNumber(number, locale)}
            </a>
          ))}
          {hasNext ? (
            <a
              href={hrefFor({ ...state, page: page + 1 })}
              rel="next"
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
              data-testid="search-next"
            >
              {t('next')}
            </a>
          ) : null}
        </nav>
      ) : null}
      {columns.length > 0 ? <CompareTray market={market} locale={locale} /> : null}
    </div>
  );
}

/** İlk sayfa, geçerli sayfanın çevresi ve son sayfa. */
export function pageNumbers(page: number, lastPage: number): number[] {
  const numbers = new Set([1, lastPage]);
  for (let n = page - PAGE_WINDOW; n <= page + PAGE_WINDOW; n += 1) {
    if (n >= 1 && n <= lastPage) numbers.add(n);
  }
  return [...numbers].sort((a, b) => a - b);
}
