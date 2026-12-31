import { formatCount } from '@argus/i18n';
import type { Locale } from '@argus/types';
import { buttonVariants, Card } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { getPathname } from '../../i18n/navigation';
import type { SearchResult } from '../../lib/listing-api';
import { savedFilters, type FilterAttribute, type SearchState } from '../../lib/search-url';
import type { ApiResult } from '../../server/api';
import { pageContext } from '../../server/context';
import { loadFavoriteIds } from '../../server/listings';
import { loadPlaceFilter } from '../../server/search';
import type { SearchFocus } from '../../server/search-pages';
import { isBlocked } from '../../lib/standing';
import { currentUser } from '../../server/session';
import { FavoriteButton } from '../listing/favorite-button';
import { SaveSearchForm } from '../listing/save-search-form';
import { FilterPanel } from './filter-panel';
import { StoreChips } from '../store/store-chips';
import { isStoreSearch } from '../../lib/store-card';
import { SearchResults } from './search-results';
import { FILTERS_ANCHOR } from './search-toolbar';
import { SubcategoryRow, type Subcategory } from './subcategory-row';

/** Sonuçların sayfa içi adresi: süzgeçler kapanınca buraya dönülür. */
const RESULTS_ANCHOR = 'results';

export interface CategoryLink {
  readonly id: string;
  readonly name: string;
  readonly href: string;
  readonly count: number;
}

/**
 * Arama ve kategori sayfasının ortak gövdesi: solda kategoriler, süzgeçler ve "aramayı kaydet";
 * sağda sonuçlar. Dar ekranda sol sütun kapalıdır, "Filtreler" bağlantısıyla tam ekran açılır. Sayfalar başlığı, adresleri ve kategori bağlantılarını verir.
 */
export async function SearchShell({
  heading,
  categories,
  state,
  attributes,
  result,
  hrefFor,
  action,
  clearHref,
  here,
  saveName,
  top,
  beforeResults,
  bodyChips,
  productCards,
  storeView,
  gameCards,
  subcategories = [],
  tree,
  chainKeys,
  focus = null,
}: {
  readonly heading: ReactNode;
  readonly categories: readonly CategoryLink[];
  readonly state: SearchState;
  readonly attributes: readonly FilterAttribute[];
  readonly result: ApiResult<SearchResult>;
  readonly hrefFor: (state: SearchState) => string;
  /** Süzgeç formunun gönderildiği adres (marka ve model yolu hariç). */
  readonly action: string;
  readonly clearHref: string;
  /** Bu sayfanın adresi (girişten sonra dönüş). */
  readonly here: string;
  readonly saveName: string;
  /** Başlığın altında, tam genişlikte (ör. kategori reklam bandı). */
  readonly top?: ReactNode;
  /** Sonuçların üstünde (ör. dijital bölüm vitrini ve kare reklamlar). */
  readonly beforeResults?: ReactNode;
  /** Süzgeçte boya/değişen çipleri (otomobil; giydirme b2). */
  readonly bodyChips?: boolean;
  /** Ürün kartı ızgarası (ızgara şablonlu dünya; giydirme c). */
  readonly productCards?: boolean;
  /** Mağaza süzgeci olmadan da mağaza görünümü (yalnızca mağazaların kategorisi; giydirme d4). */
  readonly storeView?: boolean;
  /** Oyun kartı ızgarası (dijital bölüm; giydirme e2). */
  readonly gameCards?: boolean;
  /** Başlığın altındaki renkli alt kategori satırı (görsel 1). */
  readonly subcategories?: readonly Subcategory[];
  /** Kategori listesinin yerine geçen ağaç (marka, seri, model basamaklarıyla; giydirme b3). */
  readonly tree?: ReactNode;
  /** Ağaçta seçilen alanlar: süzgeç panelinde kapalı durur, birden çok seçim için açılır. */
  readonly chainKeys?: ReadonlySet<string>;
  /** Kategorisiz metin aramasında sonuçların toplandığı kategorinin süzgeçleri. */
  readonly focus?: SearchFocus | null;
}) {
  const t = await getTranslations('web.search');
  const { locale, config } = await pageContext();
  const items = result.ok ? result.data.items : [];
  // Mağaza aramasında her kategoride mağaza kartı ve hızlı filtre çipleri (giydirme d1).
  const storeCards = storeView || isStoreSearch(state);
  const [me, favorites, places] = await Promise.all([
    currentUser(),
    loadFavoriteIds(items.map((i) => i.id)),
    loadPlaceFilter(state.placeId),
  ]);
  const login = me
    ? undefined
    : `${getPathname({ href: '/login', locale })}?next=${encodeURIComponent(here)}`;
  // Diğer marketin kullanıcısı bu marketin ilanını favoriye ekleyemez (Faz 2e).
  const saveClosed = isBlocked(me?.status, 'saveSearch');
  const canFavorite = (!me || me.market === config.code) && !isBlocked(me?.status, 'favorite');

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-8">
      {heading}
      <SubcategoryRow items={subcategories} label={t('categories')} locale={locale} />
      {top}
      <a
        href={`#${FILTERS_ANCHOR}`}
        className={buttonVariants({ variant: 'outline', className: 'gap-2 lg:hidden' })}
        data-testid="open-filters"
      >
        <svg
          aria-hidden
          viewBox="0 0 20 20"
          width={18}
          height={18}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
        >
          <path d="M3 6h7M14 6h3M3 14h3M10 14h7M12 4v4M8 12v4" />
        </svg>
        {t('filters')}
      </a>
      <div className="grid gap-6 lg:grid-cols-[17rem_1fr]">
        <aside
          id={FILTERS_ANCHOR}
          tabIndex={-1}
          aria-label={t('filters')}
          className="filter-sheet flex flex-col gap-4 outline-none"
          data-testid="filter-sheet"
        >
          <div className="sticky top-0 z-10 -mx-4 flex items-center justify-between gap-2 border-b border-border bg-band px-4 py-3 text-band-foreground lg:hidden">
            <span className="text-lg font-bold">{t('filters')}</span>
            <a
              href={`#${RESULTS_ANCHOR}`}
              className={buttonVariants({ size: 'sm' })}
              data-testid="close-filters"
            >
              {t('showResults')}
            </a>
          </div>
          {tree ? (
            tree
          ) : categories.length > 0 ? (
            <Card className="flex flex-col gap-2">
              <h2 className="font-semibold">{t('categories')}</h2>
              <ul className="flex flex-col gap-1 text-sm" data-testid="search-categories">
                {categories.map((category) => (
                  <li key={category.id}>
                    <a href={category.href} className="flex justify-between gap-2 hover:underline">
                      <span className="truncate">{category.name}</span>
                      <span className="text-muted-foreground">
                        {formatCount(category.count, locale as Locale)}
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
          <FilterPanel
            action={action}
            clearHref={clearHref}
            state={state}
            attributes={attributes}
            facets={result.ok ? result.data.facets : null}
            places={places}
            currency={config.currency}
            locale={locale}
            bodyChips={bodyChips}
            chainKeys={chainKeys}
            focus={focus}
          />
          {/* Fotoğrafla arama bir saat sonra kapanır: kaydedilmez. */}
          {saveClosed || state.like ? null : (
            <SaveSearchForm
              categoryId={state.categoryId ?? null}
              filters={savedFilters(state)}
              defaultName={saveName}
              loginHref={login}
            />
          )}
        </aside>
        <section
          id={RESULTS_ANCHOR}
          tabIndex={-1}
          aria-label={t('results')}
          className="flex min-w-0 flex-col gap-6 outline-none"
        >
          {beforeResults}
          {!gameCards && (productCards || storeCards) ? (
            <StoreChips state={state} hrefFor={hrefFor} />
          ) : null}
          <SearchResults
            result={result}
            state={state}
            hrefFor={hrefFor}
            locale={locale}
            market={config.code}
            timeZone={config.timeZone}
            productCards={productCards || storeCards}
            storeCards={storeCards}
            gameCards={gameCards}
            action={(card) =>
              canFavorite ? (
                <FavoriteButton
                  listingId={card.id}
                  initial={favorites.has(card.id)}
                  loginHref={login}
                />
              ) : null
            }
          />
        </section>
      </div>
    </div>
  );
}
