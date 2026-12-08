import { formatMoney } from '@argus/i18n';
import { buttonVariants } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { SavedSearchControls } from '../../../../components/favorites';
import { Section } from '../../../../components/page-shell';
import { Link } from '../../../../i18n/navigation';
import { savedSearchQuery } from '../../../../lib/search-url';
import type { SavedSearch } from '../../../../lib/listing-api';
import { api } from '../../../../server/api';
import { pageContext } from '../../../../server/context';
import { loadPlaces } from '../../../../server/listings';
import { requireUser } from '../../../../server/require-user';

/** Kayıtlı aramalar: aramaya dön, bildirimi aç/kapa, sil. "Yeni ilan" bildirimi Faz 3/4'te. */
export default async function SavedSearchesPage() {
  await requireUser('/account/saved-searches');
  const t = await getTranslations('web.savedSearches');
  const tSearch = await getTranslations('web.search');
  const { locale, config } = await pageContext();
  const [result, places] = await Promise.all([
    api<{ items: SavedSearch[] }>('/v1/me/saved-searches'),
    loadPlaces(),
  ]);
  const items = result.ok ? result.data.items : [];
  const placeName = new Map(places.map((p) => [p.id, p.name]));
  const money = (amountMinor: number) =>
    formatMoney({ amountMinor, currency: config.currency }, locale);

  return (
    <Section title={t('title')} description={t('description')}>
      {result.ok && items.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground" data-testid="no-searches">
          {t('empty')}
        </p>
      ) : null}
      <ul className="flex flex-col divide-y divide-border" data-testid="saved-searches">
        {items.map((search) => {
          const { filters } = search;
          const summary = [
            search.category?.name,
            filters.q ? `“${filters.q}”` : undefined,
            filters.placeId ? placeName.get(filters.placeId) : undefined,
            filters.priceMin !== undefined
              ? t('from', { price: money(filters.priceMin) })
              : undefined,
            filters.priceMax !== undefined
              ? t('to', { price: money(filters.priceMax) })
              : undefined,
            filters.safePay ? tSearch('safePay') : undefined,
            filters.sort ? tSearch(`sorts.${filters.sort}`) : undefined,
          ].filter(Boolean);
          return (
            <li key={search.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-start">
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <p className="font-semibold" data-testid="saved-search-name">
                  {search.name}
                </p>
                <p className="text-xs text-muted-foreground">{summary.join(' · ')}</p>
                {search.category || !search.categoryId ? (
                  <Link
                    href={{
                      pathname: '/search',
                      query: savedSearchQuery(search.categoryId, filters, config.currency, locale),
                    }}
                    className={buttonVariants({
                      variant: 'link',
                      size: 'sm',
                      className: 'self-start px-0',
                    })}
                    data-testid="saved-search-open"
                  >
                    {t('open')}
                  </Link>
                ) : (
                  <p className="text-xs text-muted-foreground">{t('categoryGone')}</p>
                )}
              </div>
              <SavedSearchControls id={search.id} notify={search.notify} />
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
