import { hasBodyParts, isStoreOnlyCategoryKey } from '@argus/config';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound, redirect } from 'next/navigation';
import { AdArea, AdPopupArea, AdRails } from '../../../components/ads/ad-area';
import { DigitalShowcase } from '../../../components/ads/digital-showcase';
import { SearchShell } from '../../../components/search/search-shell';
import { StoreToolbar } from '../../../components/store/store-toolbar';
import { serverEnv } from '../../../env';
import { Link } from '../../../i18n/navigation';
import { storeBreadcrumb } from '../../../lib/departments';
import { isStoreSearch } from '../../../lib/store-card';
import { storesWorldSlug } from '../../../lib/worlds';
import { isDigitalKey } from '../../../lib/ads';
import { usesProductCard } from '../../../lib/product-card';
import { alternateLanguages } from '../../../lib/listing-seo';
import { encodeSearch, pathAttributes, type SearchState } from '../../../lib/search-url';
import { loadPageAds } from '../../../server/ads';
import { pageContext } from '../../../server/context';
import {
  categoryPathname,
  loadCategorySearch,
  type CategorySearch,
} from '../../../server/search-pages';

type Props = PageProps<'/[locale]/[...path]'>;

async function load({ params, searchParams }: Props) {
  const { path } = await params;
  return loadCategorySearch(path.join('/'), JSON.stringify(await searchParams));
}

type Loaded = Extract<CategorySearch, { kind: 'ok' }>;

/** Yoldaki marka ve model etiketleri (sayım sonucundan; yoksa değer). */
function pathLabels(data: Loaded): string[] {
  const path = pathAttributes(data.attributes);
  const count = data.path.length - data.basePath.length;
  if (!path || count === 0) return [];
  const facets = data.result.ok ? data.result.data.facets.attributes : [];
  return path.slice(0, count).map((attribute) => {
    const value = data.state.attributes[attribute.key]?.values?.[0] ?? '';
    const facet = facets.find((f) => f.key === attribute.key);
    const bucket =
      facet && 'buckets' in facet ? facet.buckets.find((b) => b.value === value) : null;
    return bucket?.label ?? value;
  });
}

/**
 * Yalnızca kategori, marka, model ve sayfa numarası dizine girer; diğer süzgeçli adresler
 * `noindex, follow` (sonsuz süzgeç birleşimi dizini şişirmesin).
 */
const indexable = (query: Record<string, unknown>) =>
  Object.keys(query).every((key) => key === 'page');

export async function generateMetadata(props: Props): Promise<Metadata> {
  const data = await load(props);
  if (data.kind !== 'ok') return {};
  const { market, locale, config } = await pageContext();
  const t = await getTranslations('web.search');
  const base = serverEnv().siteUrls[market];
  const labels = pathLabels(data);
  const name = data.category.name;
  const title =
    labels.length > 0 ? t('filteredTitle', { filter: labels.join(' '), category: name }) : name;
  const page = typeof data.query.page === 'string' ? { page: data.query.page } : undefined;
  const extra = data.path.slice(data.basePath.length);
  const pathFor = (l: typeof locale) => {
    const localized = data.category.paths[l];
    return localized ? categoryPathname(l, [...localized, ...extra]) : null;
  };
  return {
    title,
    description: t('metaDescription', { name: labels.length > 0 ? title : name }),
    alternates: {
      canonical: `${base}${categoryPathname(locale, data.path, page)}`,
      ...(indexable(data.query)
        ? { languages: alternateLanguages(base, config.defaultLocale, pathFor) }
        : {}),
    },
    ...(indexable(data.query) ? {} : { robots: { index: false, follow: true } }),
  };
}

/**
 * Kategori sayfası (Faz 3c, ADR-0021): kökte kategori yolu, tek seçili marka ve model yolda.
 * İlanlar arama motorundan; süzgeçler kategorinin alanlarından.
 */
export default async function CategorySearchPage(props: Props) {
  const data = await load(props);
  if (data.kind === 'notFound') notFound();
  if (data.kind === 'redirect') redirect(data.href);
  const { locale, config } = await pageContext();
  const t = await getTranslations('web.search');
  const { category, state, basePath, result, hrefFor } = data;
  const labels = pathLabels(data);

  // Alt kategoriye geçerken metin ve genel süzgeçler kalır; alan süzgeçleri ve sayfa düşer.
  const { page: _page, view: _view, categoryId: _category, ...generic } = state;
  const keep: SearchState = { ...generic, attributes: {} };
  const keepQuery = encodeSearch(keep, { currency: config.currency, locale }).query;
  const categories = (result.ok ? result.data.facets.categories : []).map((child) => ({
    id: child.id,
    name: child.name,
    count: child.count,
    href: categoryPathname(locale, [...basePath, child.slug], keepQuery),
  }));
  const breadcrumbPath = (index: number) => basePath.slice(0, index + 1);
  // Dijital bölümün (e-pin/oyun) kendi reklam yerleri ve vitrini var (ADR-0059).
  const digital = isDigitalKey(category.key, config.ads.digitalRoot);
  const ads = await loadPageAds('category', { digital, categoryId: category.id });
  const firstPage = (state.page ?? 1) === 1;
  // Mağaza görünümü (giydirme d4): araç çubuğu, mağaza kartları ve "Mağazalar" altındaki yol.
  const storeView =
    !digital &&
    (isStoreSearch(state) ||
      category.breadcrumb.some((crumb) => isStoreOnlyCategoryKey(crumb.key)));
  const storeQuery = state.store ? { store: '1' } : undefined;
  const crumbs = storeView
    ? storeBreadcrumb(category.key, category.breadcrumb)
    : category.breadcrumb.map((crumb, depth) => ({ crumb, depth }));
  const clearQuery = { ...(state.q ? { q: state.q } : {}), ...storeQuery };
  const tWeb = await getTranslations('web');

  const shell = (
    <SearchShell
      bodyChips={hasBodyParts(category.key)}
      productCards={usesProductCard(category.key)}
      storeView={storeView}
      top={
        digital ? <AdArea ads={ads} slot="DIGITAL_TOP" /> : <AdArea ads={ads} slot="CATEGORY_TOP" />
      }
      beforeResults={
        digital && firstPage ? (
          <>
            <AdArea ads={ads} slot="DIGITAL_SQUARE_ABOVE" />
            <DigitalShowcase categoryId={category.id} />
            <AdArea ads={ads} slot="DIGITAL_SQUARE_BELOW" />
          </>
        ) : null
      }
      heading={
        <div className="flex flex-col gap-2">
          <nav aria-label={t('breadcrumb')} className="text-sm text-muted-foreground">
            <ol className="flex flex-wrap gap-1">
              {storeView ? (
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
              ) : null}
              {crumbs.map(({ crumb, depth }, index) => (
                <li key={crumb.id} className="flex gap-1">
                  {index > 0 || storeView ? <span aria-hidden>›</span> : null}
                  <a
                    href={categoryPathname(locale, breadcrumbPath(depth), storeQuery)}
                    className="hover:underline"
                  >
                    {crumb.name}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
          <h1 className="text-3xl font-bold" data-testid="category-title">
            {labels.length > 0 ? labels.join(' ') : category.name}
          </h1>
        </div>
      }
      categories={categories}
      state={state}
      attributes={data.attributes}
      result={result}
      hrefFor={hrefFor}
      action={categoryPathname(locale, basePath)}
      clearHref={categoryPathname(locale, basePath, clearQuery)}
      here={hrefFor(state)}
      saveName={labels.length > 0 ? `${labels.join(' ')} – ${category.name}` : category.name}
    />
  );
  return (
    <>
      {storeView ? <StoreToolbar state={state} /> : null}
      {digital ? <AdRails ads={ads}>{shell}</AdRails> : shell}
      <AdPopupArea ads={ads} />
    </>
  );
}
