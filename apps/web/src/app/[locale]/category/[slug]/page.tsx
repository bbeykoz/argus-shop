import { currencySymbol } from '@argus/i18n';
import type { Locale } from '@argus/types';
import { Alert, Button, buttonVariants, Card, Field, Input, Select } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { FavoriteButton } from '../../../../components/listing/favorite-button';
import { CardGrid, ListingCard } from '../../../../components/listing/listing-card';
import { SaveSearchForm } from '../../../../components/listing/save-search-form';
import { serverEnv } from '../../../../env';
import { getPathname, Link } from '../../../../i18n/navigation';
import { browseHref, browseQuery, parseBrowseParams } from '../../../../lib/browse';
import { BROWSE_SORTS, type ListingCard as Card_, type Page } from '../../../../lib/listing-api';
import { alternateLanguages } from '../../../../lib/listing-seo';
import { api } from '../../../../server/api';
import { pageContext } from '../../../../server/context';
import { loadCategoryPage, loadFavoriteIds, loadPlaces } from '../../../../server/listings';
import { currentUser } from '../../../../server/session';

const categoryHref = (slug: string) => ({
  pathname: '/category/[slug]' as const,
  params: { slug },
});

export async function generateMetadata({
  params,
}: PageProps<'/[locale]/category/[slug]'>): Promise<Metadata> {
  const { slug } = await params;
  const category = await loadCategoryPage(slug);
  if (!category) return {};
  const { market, locale, config } = await pageContext();
  const base = serverEnv().siteUrls[market];
  const path = (l: Locale) => {
    const localized = category.slugs[l];
    return localized ? getPathname({ href: categoryHref(localized), locale: l }) : null;
  };
  const t = await getTranslations('web.category');
  return {
    title: category.name,
    description: t('metaDescription', { name: category.name }),
    alternates: {
      canonical: `${base}${getPathname({ href: categoryHref(category.slug), locale })}`,
      languages: alternateLanguages(base, config.defaultLocale, path),
    },
  };
}

/**
 * Kategori sayfası: alt kategoriler, filtreler (il/oblast, fiyat aralığı, sıralama), ilanlar ve
 * "aramayı kaydet". Arama motoru Faz 3'te; şimdilik veritabanından listelenir.
 */
export default async function CategoryPage({
  params,
  searchParams,
}: PageProps<'/[locale]/category/[slug]'>) {
  const { slug } = await params;
  const category = await loadCategoryPage(slug);
  if (!category) notFound();
  const { locale, config } = await pageContext();
  const t = await getTranslations('web.category');
  const currency = config.currency;
  const filters = parseBrowseParams(await searchParams, currency, locale);
  const [result, places, me] = await Promise.all([
    api<Page<Card_>>(`/v1/listings?${browseQuery(category.id, filters)}`, { auth: false }),
    loadPlaces(),
    currentUser(),
  ]);
  const items = result.ok ? result.data.items : [];
  const favorites = await loadFavoriteIds(items.map((i) => i.id));
  const { cursor: _cursor, ...current } = filters;
  const query = browseHref(current, currency, locale);
  const here = getPathname({ href: { ...categoryHref(category.slug), query }, locale });
  const login = me
    ? undefined
    : `${getPathname({ href: '/login', locale })}?next=${encodeURIComponent(here)}`;
  const symbol = currencySymbol(currency, locale);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8">
      <nav aria-label={t('breadcrumb')} className="text-sm text-muted-foreground">
        <ol className="flex flex-wrap gap-1">
          {category.breadcrumb.map((crumb, index) => (
            <li key={crumb.id} className="flex gap-1">
              {index > 0 ? <span aria-hidden>›</span> : null}
              <Link href={categoryHref(crumb.slug)} className="hover:underline">
                {crumb.name}
              </Link>
            </li>
          ))}
        </ol>
      </nav>
      <h1 className="text-3xl font-bold" data-testid="category-title">
        {category.name}
      </h1>
      {category.children.length > 0 ? (
        <ul className="flex flex-wrap gap-2" aria-label={t('subcategories')}>
          {category.children.map((child) => (
            <li key={child.id}>
              <Link
                href={categoryHref(child.slug)}
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
              >
                {child.name}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[16rem_1fr]">
        <aside className="flex flex-col gap-4">
          <Card className="flex flex-col gap-3">
            <h2 className="font-semibold">{t('filters')}</h2>
            <form method="get" className="flex flex-col gap-3" data-testid="browse-filters">
              <Field id="filter-place" label={t('place')}>
                <Select id="filter-place" name="place" defaultValue={current.placeId ?? ''}>
                  <option value="">{t('anyPlace')}</option>
                  {places.map((place) => (
                    <option key={place.id} value={place.id}>
                      {place.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <div className="grid grid-cols-2 gap-2">
                <Field id="filter-min" label={t('priceMin', { symbol })}>
                  <Input
                    id="filter-min"
                    name="min"
                    inputMode="decimal"
                    defaultValue={query.min ?? ''}
                  />
                </Field>
                <Field id="filter-max" label={t('priceMax', { symbol })}>
                  <Input
                    id="filter-max"
                    name="max"
                    inputMode="decimal"
                    defaultValue={query.max ?? ''}
                  />
                </Field>
              </div>
              <Field id="filter-sort" label={t('sort')}>
                <Select id="filter-sort" name="sort" defaultValue={current.sort ?? 'newest'}>
                  {BROWSE_SORTS.map((sort) => (
                    <option key={sort} value={sort}>
                      {t(`sorts.${sort}`)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Button type="submit" size="sm">
                {t('apply')}
              </Button>
            </form>
          </Card>
          <SaveSearchForm
            categoryId={category.id}
            currency={currency}
            locale={locale}
            params={query}
            defaultName={category.name}
            loginHref={login}
          />
        </aside>

        <section aria-label={t('results')} className="flex flex-col gap-4">
          {!result.ok ? <Alert tone="danger">{result.error.message}</Alert> : null}
          {result.ok && items.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground" data-testid="no-results">
              {t('empty')}
            </p>
          ) : null}
          <CardGrid testId="browse-results">
            {items.map((card) => (
              <li key={card.id}>
                <ListingCard
                  card={card}
                  locale={locale}
                  action={
                    !me || me.market === config.code ? (
                      <FavoriteButton
                        listingId={card.id}
                        initial={favorites.has(card.id)}
                        loginHref={login}
                      />
                    ) : null
                  }
                />
              </li>
            ))}
          </CardGrid>
          {result.ok && result.data.nextCursor ? (
            <Link
              href={{
                ...categoryHref(category.slug),
                query: { ...query, cursor: result.data.nextCursor },
              }}
              className={buttonVariants({ variant: 'outline', className: 'self-center' })}
            >
              {t('more')}
            </Link>
          ) : null}
        </section>
      </div>
    </div>
  );
}
