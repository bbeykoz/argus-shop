import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { SearchShell } from '../../../components/search/search-shell';
import { encodeSearch, type SearchState } from '../../../lib/search-url';
import { pageContext } from '../../../server/context';
import { categoryPathname, loadSearchPage, searchPathname } from '../../../server/search-pages';

type Props = PageProps<'/[locale]/search'>;

const load = async ({ searchParams }: Props) => loadSearchPage(JSON.stringify(await searchParams));

/** İç arama sonuçları dizine girmez (`noindex, follow`). */
export async function generateMetadata(props: Props): Promise<Metadata> {
  const data = await load(props);
  const t = await getTranslations('web.search');
  const q = data.kind === 'ok' ? data.state.q : undefined;
  return {
    title: q ? t('metaTitle', { query: q }) : t('title'),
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
  const { page: _page, view: _view, ...generic } = state;
  const keep: SearchState = { ...generic, attributes: {} };
  const keepQuery = encodeSearch(keep, { currency: config.currency, locale }).query;
  const categories = (result.ok ? result.data.facets.categories : []).map((root) => ({
    id: root.id,
    name: root.name,
    count: root.count,
    href: categoryPathname(locale, [root.slug], keepQuery),
  }));
  const title = state.q ? t('titleFor', { query: state.q }) : t('title');

  return (
    <SearchShell
      heading={
        <h1 className="text-3xl font-bold" data-testid="search-title">
          {title}
        </h1>
      }
      categories={categories}
      state={state}
      attributes={[]}
      result={result}
      hrefFor={hrefFor}
      action={searchPathname(locale)}
      clearHref={searchPathname(locale, state.q ? { q: state.q } : undefined)}
      here={hrefFor(state)}
      saveName={state.q ?? title}
    />
  );
}
