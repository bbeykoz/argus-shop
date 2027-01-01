import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { storesWorldSlug } from '../../../lib/worlds';
import { SearchShell } from '../../../components/search/search-shell';
import { SearchedBeacon } from '../../../components/search/searched-beacon';
import { SearchedPhoto } from '../../../components/search/searched-photo';
import { StoreToolbar } from '../../../components/store/store-toolbar';
import { Link } from '../../../i18n/navigation';
import { clearedSearch, isStoreSearch } from '../../../lib/store-card';
import { encodeSearch, type SearchState } from '../../../lib/search-url';
import { pageContext } from '../../../server/context';
import { categoryTrailById } from '../../../server/search';
import {
  categoryPathname,
  loadSearchFocus,
  loadSearchPage,
  searchPathname,
} from '../../../server/search-pages';

type Props = PageProps<'/[locale]/search'>;

const load = async ({ searchParams }: Props) => loadSearchPage(JSON.stringify(await searchParams));

/** Mağaza bölümünün ya da rafının adı; ikisi de değilse null (giydirme d4). */
async function storeTitle(state: SearchState): Promise<string | null> {
  if (!state.store) return null;
  const t = await getTranslations('web');
  if (state.department) return t(`departments.names.${state.department}`);
  if (state.priceDrop) return t('storefront.priceDrops');
  if (state.sort === 'bestselling') return t('storefront.bestSellers');
  return null;
}

/** İç arama sonuçları dizine girmez (`noindex, follow`). */
export async function generateMetadata(props: Props): Promise<Metadata> {
  const data = await load(props);
  const t = await getTranslations('web.search');
  const q = data.kind === 'ok' ? data.state.q : undefined;
  const shelf = data.kind === 'ok' ? await storeTitle(data.state) : null;
  const photo = data.kind === 'ok' && data.state.like !== undefined;
  return {
    title: photo ? t('photoTitle') : q ? t('metaTitle', { query: q }) : (shelf ?? t('title')),
    robots: { index: false, follow: true },
  };
}

/**
 * Arama sayfası (Faz 3c): kategorisiz metin araması; kategori listesi sayılarıyla. Kategori
 * seçilince kategori sayfasına geçilir (metin ve genel süzgeçler kalır).
 */
export default async function SearchPage(props: Props) {
  const data = await load(props);
  if (data.kind === 'redirect') redirect(data.href);
  const { locale, config } = await pageContext();
  const t = await getTranslations('web.search');
  const { state, result, hrefFor } = data;
  const { page: _page, view: _view, department, ...generic } = state;
  const keep: SearchState = { ...generic, attributes: {} };
  const keepQuery = encodeSearch(keep, { currency: config.currency, locale }).query;
  // Bölümde sayılan kategoriler kök değildir: adres kökten yürünen yoldur.
  const categories = await Promise.all(
    (result.ok ? result.data.facets.categories : []).map(async (category) => {
      const trail = department ? await categoryTrailById(category.id) : [category];
      return {
        id: category.id,
        name: category.name,
        count: category.count,
        href: categoryPathname(
          locale,
          trail.map((node) => node.slug),
          keepQuery,
        ),
      };
    }),
  );
  const focus = await loadSearchFocus(state, result);
  const shelf = await storeTitle(state);
  const title = state.like
    ? t('photoTitle')
    : state.q
      ? t('titleFor', { query: state.q })
      : (shelf ?? t('title'));
  const store = isStoreSearch(state);
  const cleared = encodeSearch(clearedSearch(state), { currency: config.currency, locale }).query;
  const tWeb = await getTranslations('web');

  const shell = (
    <SearchShell
      heading={
        <div className="flex flex-col gap-2">
          {store ? (
            <nav aria-label={t('breadcrumb')} className="text-sm text-muted-foreground">
              <ol className="flex flex-wrap gap-1">
                <li>
                  <Link
                    href={{
                      pathname: '/explore/[world]',
                      params: { world: storesWorldSlug(locale) },
                    }}
                    className="hover:underline"
                  >
                    {tWeb('worlds.stores.name')}
                  </Link>
                </li>
                {department ? (
                  <li className="flex gap-1">
                    <span aria-hidden>›</span>
                    <span>{tWeb(`departments.names.${department}`)}</span>
                  </li>
                ) : null}
              </ol>
            </nav>
          ) : null}
          <div className="flex items-center gap-4">
            {state.like ? <SearchedPhoto id={state.like} /> : null}
            <div>
              <h1 className="text-3xl font-bold" data-testid="search-title">
                {title}
              </h1>
              {state.like ? (
                <p className="text-sm text-muted-foreground">{t('photoHint')}</p>
              ) : null}
            </div>
          </div>
        </div>
      }
      categories={categories}
      state={state}
      attributes={[]}
      focus={focus}
      result={result}
      hrefFor={hrefFor}
      action={searchPathname(locale)}
      clearHref={searchPathname(locale, cleared)}
      here={hrefFor(state)}
      saveName={state.q ?? title}
    />
  );
  return (
    <>
      {store ? <StoreToolbar state={state} /> : null}
      {shell}
      {state.q && !state.like && !state.page && result.ok && result.data.total.value > 0 ? (
        <SearchedBeacon q={state.q} />
      ) : null}
    </>
  );
}
