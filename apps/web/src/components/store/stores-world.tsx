import type { Locale } from '@argus/types';
import { getTranslations } from 'next-intl/server';
import type { ListingCard, SearchResult } from '../../lib/listing-api';
import { encodeSearch, type SearchState } from '../../lib/search-url';
import type { FeaturedStore } from '../../lib/stores';
import { pageContext } from '../../server/context';
import { loadDepartmentMenu } from '../../server/departments';
import { cachedPublic, PUBLIC_TTL } from '../../server/public-cache';
import { searchPathname } from '../../server/search-pages';
import { CardGrid } from '../listing/listing-card';
import { ProductCard } from '../secondhand/product-card';
import { Glyph } from '../world/glyph';
import { FeaturedStores } from './featured-stores';
import { StoreChips } from './store-chips';

const RAIL_SIZE = 12;
/** Bundan az ürün varsa raf çizilmez (aynı ilanlar altta zaten var). */
const RAIL_MIN = 3;
const STORES: SearchState = { store: true, attributes: {} };

/**
 * Mağaza dünyası (giydirme d1, trendyol deseni): hızlı filtre çipleri, bölüm karoları, öne
 * çıkan mağazalar, çok satanlar ve fiyatı düşenler rafları (giydirme d3; gerçek satış ve fiyat
 * geçmişinden) ve mağazalardan son ürünler. Yeterli satış yokken popüler ürünler gösterilir.
 */
export async function StoresWorld({ latest }: { readonly latest: SearchResult | null }) {
  const t = await getTranslations('web.storefront');
  const tWorlds = await getTranslations('web.worlds');
  const { locale, config } = await pageContext();
  const rail = (query: string) =>
    cachedPublic<SearchResult>(
      `/v1/search?store=true&${query}&size=${RAIL_SIZE}`,
      PUBLIC_TTL.discovery,
    );
  const [departments, featured, best, drops, popular] = await Promise.all([
    loadDepartmentMenu(),
    cachedPublic<{ items: FeaturedStore[] }>('/v1/stores?size=12', PUBLIC_TTL.discovery),
    rail('sort=bestselling'),
    rail('priceDrop=true'),
    rail('sort=popular'),
  ]);
  const query = (state: SearchState) =>
    encodeSearch(state, { currency: config.currency, locale }).query;
  const favorites = (popular.ok ? popular.data.items : []).filter(
    (card) => (card.favoriteCount ?? 0) > 0,
  );
  const bestSellers = best.ok ? best.data.items : [];
  const all = (state: Partial<SearchState>) => ({
    href: searchPathname(locale, query({ ...STORES, ...state })),
    label: tWorlds('all'),
  });
  const items = latest?.items ?? [];

  return (
    <>
      <StoreChips state={STORES} hrefFor={(state) => searchPathname(locale, query(state))} />
      <nav aria-label={t('categories')} data-testid="store-categories">
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-11">
          {departments.map((department) => (
            <li key={department.id}>
              <a
                href={department.href}
                className="group flex h-full flex-col items-center gap-2 rounded-xl border border-border bg-card px-1.5 py-3 text-center text-xs font-semibold transition hover:border-primary motion-safe:hover:-translate-y-1 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
              >
                <span className="flex size-12 items-center justify-center rounded-full bg-accent-muted text-accent transition-colors group-hover:bg-primary group-hover:text-primary-foreground motion-reduce:transition-none">
                  <Glyph name={department.icon} className="size-6" />
                </span>
                <span className="w-full hyphens-auto break-words">{department.name}</span>
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <FeaturedStores stores={featured.ok ? featured.data.items : []} />
      {bestSellers.length >= RAIL_MIN ? (
        <Rail
          id="stores-best-sellers"
          cards={bestSellers}
          locale={locale}
          title={t('bestSellers')}
          all={all({ sort: 'bestselling' })}
          ranked
        />
      ) : (
        <Rail id="stores-popular" cards={favorites} locale={locale} title={t('popular')} />
      )}
      <Rail
        id="stores-price-drops"
        cards={drops.ok ? drops.data.items : []}
        locale={locale}
        title={t('priceDrops')}
        note={t('priceDropsNote')}
        all={all({ priceDrop: true })}
      />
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

/** Yatay ürün rafı; `ranked` ilk üçe sıra numarası koyar. */
function Rail({
  id,
  cards,
  locale,
  title,
  note,
  all,
  ranked = false,
}: {
  readonly id: string;
  readonly cards: readonly ListingCard[];
  readonly locale: Locale;
  readonly title: string;
  readonly note?: string;
  /** Rafın tamamı: adres ve bağlantı metni. */
  readonly all?: { readonly href: string; readonly label: string };
  readonly ranked?: boolean;
}) {
  if (cards.length < RAIL_MIN) return null;
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-3 rounded-2xl border border-border bg-muted/50 p-4"
    >
      <div className="flex items-end justify-between gap-2">
        <div>
          <h2 id={id} className="text-xl font-bold">
            {title}
          </h2>
          {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
        </div>
        {all ? (
          <a
            href={all.href}
            className="shrink-0 whitespace-nowrap text-sm font-semibold text-primary hover:underline"
          >
            {all.label}
          </a>
        ) : null}
      </div>
      <ul className="flex snap-x gap-3 overflow-x-auto pb-3 pt-1" data-testid={id}>
        {cards.map((card, index) => (
          <li key={card.id} className="w-44 shrink-0 snap-start sm:w-52">
            <ProductCard
              card={card}
              locale={locale}
              store
              {...(ranked && index < 3 ? { rank: index + 1 } : {})}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
