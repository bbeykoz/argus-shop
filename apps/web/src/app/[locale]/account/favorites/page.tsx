import { formatMoney } from '@argus/i18n';
import { buttonVariants, cn } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import {
  CreateListForm,
  DeleteListButton,
  FavoriteControls,
  NotifyAllButtons,
} from '../../../../components/favorites';
import { ListingCard } from '../../../../components/listing/listing-card';
import { Section } from '../../../../components/page-shell';
import { Link } from '../../../../i18n/navigation';
import {
  isUuid,
  type FavoriteItem,
  type FavoriteList,
  type Page,
} from '../../../../lib/listing-api';
import { api } from '../../../../server/api';
import { pageContext } from '../../../../server/context';
import { requireUser } from '../../../../server/require-user';

function tabClass(active: boolean) {
  return cn(
    'rounded-full px-3 py-1 text-sm',
    active ? 'bg-primary text-primary-foreground' : 'bg-muted hover:bg-muted/70',
  );
}

/** Favoriler: listeler (sekme), ilanlar, liste ve bildirim ayarları. */
export default async function FavoritesPage({
  searchParams,
}: PageProps<'/[locale]/account/favorites'>) {
  await requireUser('/account/favorites');
  const query = await searchParams;
  const list = query.list === 'none' || isUuid(query.list) ? query.list : undefined;
  const cursor = isUuid(query.cursor) ? query.cursor : undefined;
  const t = await getTranslations('web.favorites');
  const { locale } = await pageContext();

  const params = new URLSearchParams();
  if (list) params.set('list', list);
  if (cursor) params.set('cursor', cursor);
  const [favorites, lists] = await Promise.all([
    api<Page<FavoriteItem>>(`/v1/me/favorites?${params.toString()}`),
    api<{ items: FavoriteList[]; unlisted: number }>('/v1/me/favorite-lists'),
  ]);
  const listItems = lists.ok ? lists.data.items : [];
  const items = favorites.ok ? favorites.data.items : [];
  const tabs = [
    { key: undefined, label: t('all') },
    {
      key: 'none',
      label: t('tab', { label: t('noList'), count: lists.ok ? lists.data.unlisted : 0 }),
    },
    ...listItems.map((l) => ({ key: l.id, label: t('tab', { label: l.name, count: l.count }) })),
  ];

  return (
    <Section title={t('title')} description={t('description')}>
      <nav aria-label={t('lists')} className="flex flex-wrap gap-1" data-testid="favorite-tabs">
        {tabs.map((tab) => (
          <Link
            key={tab.key ?? 'all'}
            href={{ pathname: '/account/favorites', query: tab.key ? { list: tab.key } : {} }}
            aria-current={tab.key === list ? 'page' : undefined}
            className={tabClass(tab.key === list)}
          >
            {tab.label}
          </Link>
        ))}
      </nav>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <CreateListForm />
        {list && list !== 'none' ? <DeleteListButton id={list} /> : null}
      </div>
      <NotifyAllButtons />
      {favorites.ok && items.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground" data-testid="no-favorites">
          {t('empty')}
        </p>
      ) : null}
      <ul className="flex flex-col divide-y divide-border" data-testid="favorites">
        {items.map((item) => (
          <li key={item.id} className="grid gap-4 py-4 sm:grid-cols-[12rem_1fr_12rem]">
            {item.listing ? (
              <ListingCard card={item.listing} locale={locale} />
            ) : (
              <div className="flex aspect-[4/3] items-center justify-center rounded-xl bg-muted p-3 text-center text-sm text-muted-foreground">
                {t('unavailable')}
              </div>
            )}
            <div className="flex flex-col gap-1 text-sm">
              {item.priceAtSave && item.listing?.price ? (
                <p className="text-muted-foreground">
                  {t('priceAtSave', { price: formatMoney(item.priceAtSave, locale) })}
                </p>
              ) : null}
            </div>
            <FavoriteControls
              listingId={item.listingId}
              listId={item.listId}
              notify={item.notify}
              lists={listItems}
            />
          </li>
        ))}
      </ul>
      {favorites.ok && favorites.data.nextCursor ? (
        <Link
          href={{
            pathname: '/account/favorites',
            query: { ...(list ? { list } : {}), cursor: favorites.data.nextCursor },
          }}
          className={buttonVariants({ variant: 'outline', className: 'self-center' })}
        >
          {t('more')}
        </Link>
      ) : null}
    </Section>
  );
}
