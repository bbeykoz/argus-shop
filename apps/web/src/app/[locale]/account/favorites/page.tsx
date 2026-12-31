import { formatPrice } from '@argus/i18n';
import { listingSlugParam } from '@argus/types';
import { buttonVariants, cn } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import {
  CreateListForm,
  DeleteListButton,
  FavoriteControls,
  NotifyAllButtons,
} from '../../../../components/favorites';
import { MyBoards } from '../../../../components/boards/my-boards';
import { AcceptFavoriteOffer } from '../../../../components/favorite-offer/accept-favorite-offer';
import { FavoriteOfferCard } from '../../../../components/favorite-offer/favorite-offer-card';
import { OrderThumb } from '../../../../components/orders/order-thumb';
import { Section } from '../../../../components/page-shell';
import { Link } from '../../../../i18n/navigation';
import {
  isUuid,
  type FavoriteItem,
  type FavoriteList,
  type Page,
} from '../../../../lib/listing-api';
import { api } from '../../../../server/api';
import { loadMyBoards } from '../../../../server/boards';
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
  const { locale, config } = await pageContext();

  const params = new URLSearchParams();
  if (list) params.set('list', list);
  if (cursor) params.set('cursor', cursor);
  const [favorites, lists, boards] = await Promise.all([
    api<Page<FavoriteItem>>(`/v1/me/favorites?${params.toString()}`),
    api<{ items: FavoriteList[]; unlisted: number }>('/v1/me/favorite-lists'),
    loadMyBoards(),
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
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-xl bg-muted/50 p-3">
        <CreateListForm />
        {list && list !== 'none' ? <DeleteListButton id={list} /> : null}
        <NotifyAllButtons />
      </div>
      <MyBoards
        boards={boards}
        listings={items.flatMap((item) => (item.listing ? [item.listing] : []))}
      />
      {favorites.ok && items.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground" data-testid="no-favorites">
          {t('empty')}
        </p>
      ) : null}
      <ul className="flex flex-col divide-y divide-border" data-testid="favorites">
        {items.map((item) => (
          <li
            key={item.id}
            className="grid grid-cols-[6rem_minmax(0,1fr)] gap-x-4 gap-y-2 py-4 sm:grid-cols-[7.5rem_minmax(0,1fr)_auto]"
          >
            {item.listing ? (
              <>
                <OrderThumb cover={item.listing.cover} className="size-24 rounded-xl sm:size-30" />
                <div className="flex min-w-0 flex-col gap-1">
                  <Link
                    href={{
                      pathname: '/listing/[slug]',
                      params: { slug: listingSlugParam(item.listing.slug, item.listing.id) },
                    }}
                    className="line-clamp-2 font-semibold hover:underline"
                  >
                    {item.listing.title}
                  </Link>
                  {item.listing.price ? (
                    <p className="text-lg font-black tabular-nums">
                      {formatPrice(item.listing.price, locale)}
                    </p>
                  ) : null}
                  {item.priceAtSave && item.listing.price ? (
                    <p className="text-xs text-muted-foreground">
                      {t('priceAtSave', { price: formatPrice(item.priceAtSave, locale) })}
                    </p>
                  ) : null}
                  {item.listing.place.length > 0 ? (
                    <p className="text-xs text-muted-foreground">{item.listing.place.join(', ')}</p>
                  ) : null}
                </div>
              </>
            ) : (
              <p className="col-span-full flex items-center rounded-xl bg-muted p-4 text-sm text-muted-foreground sm:col-span-2">
                {t('unavailable')}
              </p>
            )}
            <div className="max-sm:col-span-full">
              <FavoriteControls
                listingId={item.listingId}
                listId={item.listId}
                notify={item.notify}
                lists={listItems}
              />
            </div>
            {item.offer ? (
              <div className="col-span-full" data-testid="favorite-offer">
                <FavoriteOfferCard
                  compact
                  amount={item.offer.amount}
                  price={item.listing?.price ?? null}
                  expiresAt={item.offer.expiresAt}
                  locale={locale}
                  timeZone={config.timeZone}
                >
                  <div className="sm:self-start">
                    <AcceptFavoriteOffer offer={item.offer} />
                  </div>
                </FavoriteOfferCard>
              </div>
            ) : null}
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
