import { formatPrice } from '@argus/i18n';
import { listingSlugParam } from '@argus/types';
import { Badge, buttonVariants, cn, Select } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import {
  CreateListForm,
  DeleteListButton,
  FavoriteControls,
  NotifyAllButtons,
} from '../../../../components/favorites';
import { ListSearch } from '../../../../components/account/list-search';
import { ListingNote } from '../../../../components/listing/listing-note';
import { MyBoards } from '../../../../components/boards/my-boards';
import { AcceptFavoriteOffer } from '../../../../components/favorite-offer/accept-favorite-offer';
import { FavoriteOfferCard } from '../../../../components/favorite-offer/favorite-offer-card';
import { OrderThumb } from '../../../../components/orders/order-thumb';
import { Section } from '../../../../components/page-shell';
import { getPathname, Link } from '../../../../i18n/navigation';
import {
  FAVORITE_SHOWS,
  FAVORITE_SORTS,
  listQuery,
  oneOf,
  queryOf,
} from '../../../../lib/account-lists';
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
  const q = listQuery(query.q);
  const sort = oneOf(FAVORITE_SORTS, query.sort);
  const show = oneOf(FAVORITE_SHOWS, query.show);
  const searched = Boolean(q || (show && show !== 'all'));
  const t = await getTranslations('web.favorites');
  const tSearch = await getTranslations('web.accountSearch');
  const { locale, config } = await pageContext();

  const params = new URLSearchParams(queryOf({ list, cursor, q, sort, show }));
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
      <ListSearch
        action={getPathname({ href: '/account/favorites', locale })}
        q={q}
        placeholder={t('search')}
        hidden={{ list }}
        clearHref={
          searched || sort
            ? getPathname({
                href: { pathname: '/account/favorites', query: queryOf({ list }) },
                locale,
              })
            : null
        }
      >
        <Select
          name="sort"
          defaultValue={sort ?? 'newest'}
          aria-label={t('sort')}
          className="w-auto min-w-0 max-sm:flex-1"
          data-testid="favorites-sort"
        >
          {FAVORITE_SORTS.map((option) => (
            <option key={option} value={option}>
              {t(`sorts.${option}`)}
            </option>
          ))}
        </Select>
        <Select
          name="show"
          defaultValue={show ?? 'all'}
          aria-label={t('show')}
          className="w-auto min-w-0 max-sm:flex-1"
          data-testid="favorites-show"
        >
          {FAVORITE_SHOWS.map((option) => (
            <option key={option} value={option}>
              {t(`shows.${option}`)}
            </option>
          ))}
        </Select>
      </ListSearch>
      <MyBoards
        boards={boards}
        listings={items.flatMap((item) => (item.listing ? [item.listing] : []))}
      />
      {favorites.ok && items.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground" data-testid="no-favorites">
          {searched ? tSearch('none') : t('empty')}
        </p>
      ) : null}
      <ul className="flex flex-col divide-y divide-border" data-testid="favorites">
        {items.map((item) => (
          <li
            key={item.id}
            className="grid grid-cols-[5rem_minmax(0,1fr)] gap-x-3 gap-y-2 py-3 sm:grid-cols-[7.5rem_minmax(0,1fr)_auto] sm:gap-x-4 sm:py-4"
          >
            {item.listing ? (
              <>
                <OrderThumb cover={item.listing.cover} className="size-20 rounded-xl sm:size-30" />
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
                    <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      {t('priceAtSave', { price: formatPrice(item.priceAtSave, locale) })}
                      {item.priceAtSave.amountMinor > item.listing.price.amountMinor ? (
                        <Badge tone="trust">
                          {t('dropped', {
                            rate: 1 - item.listing.price.amountMinor / item.priceAtSave.amountMinor,
                          })}
                        </Badge>
                      ) : null}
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
            <div className="max-sm:order-last max-sm:col-span-full">
              <FavoriteControls
                listingId={item.listingId}
                listId={item.listId}
                notify={item.notify}
                lists={listItems}
              />
            </div>
            <ListingNote
              listingId={item.listingId}
              favorite
              initial={item.note}
              className="col-span-full"
            />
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
            query: queryOf({ list, q, sort, show, cursor: favorites.data.nextCursor }),
          }}
          className={buttonVariants({ variant: 'outline', className: 'self-center' })}
        >
          {t('more')}
        </Link>
      ) : null}
    </Section>
  );
}
