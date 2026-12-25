import type { Locale } from '@argus/types';
import { getTranslations } from 'next-intl/server';
import { formatNumber } from '@argus/i18n';
import type { ListingCard, SearchResult } from '../../lib/listing-api';
import { encodeSearch, type SearchState } from '../../lib/search-url';
import type { FeaturedStore } from '../../lib/stores';
import { pageContext } from '../../server/context';
import { cachedPublic, PUBLIC_TTL } from '../../server/public-cache';
import { categoryPathname, searchPathname } from '../../server/search-pages';
import { CardGrid } from '../listing/listing-card';
import { ProductCard } from '../secondhand/product-card';
import { FeaturedStores } from './featured-stores';
import { StoreChips } from './store-chips';

const POPULAR = 12;
/** Bundan az favorili ürün varsa "Popüler ürünler" çizilmez (aynı ilanlar altta zaten var). */
const POPULAR_MIN = 3;
const STORES: SearchState = { store: true, attributes: {} };

/**
 * Mağaza dünyası (giydirme d1, trendyol deseni): hızlı filtre çipleri, mağaza kategorileri, öne
 * çıkan mağazalar, popüler ürünler ve mağazalardan son ürünler.
 */
export async function StoresWorld({ latest }: { readonly latest: SearchResult | null }) {
  const t = await getTranslations('web.storefront');
  const tWorlds = await getTranslations('web.worlds');
  const { locale, config } = await pageContext();
  const [featured, popular] = await Promise.all([
    cachedPublic<{ items: FeaturedStore[] }>('/v1/stores?size=12', PUBLIC_TTL.discovery),
    cachedPublic<SearchResult>(
      `/v1/search?store=true&sort=popular&size=${POPULAR}`,
      PUBLIC_TTL.discovery,
    ),
  ]);
  const query = (state: SearchState) =>
    encodeSearch(state, { currency: config.currency, locale }).query;
  const favorites = (popular.ok ? popular.data.items : []).filter(
    (card) => (card.favoriteCount ?? 0) > 0,
  );
  const items = latest?.items ?? [];
  const categories = latest?.facets.categories ?? [];

  return (
    <>
      <StoreChips state={STORES} hrefFor={(state) => searchPathname(locale, query(state))} />
      {categories.length > 0 ? (
        <nav aria-label={t('categories')} data-testid="store-categories">
          <ul className="flex flex-wrap gap-2">
            {categories.map((category) => (
              <li key={category.id}>
                <a
                  href={categoryPathname(locale, [category.slug], query(STORES))}
                  className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-4 py-3 text-sm font-semibold transition hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
                >
                  {category.name}
                  <span className="text-xs font-normal text-muted-foreground">
                    {formatNumber(category.count, locale)}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
      <FeaturedStores stores={featured.ok ? featured.data.items : []} />
      {favorites.length >= POPULAR_MIN ? (
        <PopularRail cards={favorites} locale={locale} title={t('popular')} />
      ) : null}
      {items.length > 0 ? (
        <section aria-labelledby="stores-latest" className="flex flex-col gap-4">
          <div className="flex items-end justify-between gap-2">
            <h2 id="stores-latest" className="text-2xl font-bold">
              {tWorlds('stores.latest')}
            </h2>
            <a
              href={searchPathname(locale, query(STORES))}
              className="shrink-0 whitespace-nowrap text-sm font-semibold text-primary hover:underline"
            >
              {tWorlds('all')}
            </a>
          </div>
          <CardGrid testId="stores-latest">
            {items.map((card) => (
              <li key={card.id}>
                <ProductCard card={card} locale={locale} store />
              </li>
            ))}
          </CardGrid>
        </section>
      ) : null}
    </>
  );
}

function PopularRail({
  cards,
  locale,
  title,
}: {
  readonly cards: readonly ListingCard[];
  readonly locale: Locale;
  readonly title: string;
}) {
  return (
    <section
      aria-labelledby="stores-popular"
      className="flex flex-col gap-3 rounded-2xl border border-border bg-muted/50 p-4"
    >
      <h2 id="stores-popular" className="text-xl font-bold">
        {title}
      </h2>
      <ul className="flex snap-x gap-3 overflow-x-auto pb-3 pt-1" data-testid="stores-popular">
        {cards.map((card) => (
          <li key={card.id} className="w-44 shrink-0 snap-start sm:w-52">
            <ProductCard card={card} locale={locale} store />
          </li>
        ))}
      </ul>
    </section>
  );
}
