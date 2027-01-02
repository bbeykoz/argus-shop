import { posterKind } from '@argus/config';
import { formatMoney, slugify } from '@argus/i18n';
import { LISTING_STATUSES, listingSlugParam, type ListingStatus } from '@argus/types';
import { Alert, Badge, buttonVariants, cn } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { BulkCheckbox, BulkListings } from '../../../../components/listing/bulk-listings';
import { MyListingActions } from '../../../../components/listing/my-listing-actions';
import { HolidayPanel } from '../../../../components/holiday/holiday-panel';
import { Section } from '../../../../components/page-shell';
import { ListSearch } from '../../../../components/account/list-search';
import { getPathname, Link } from '../../../../i18n/navigation';
import { listQuery, queryOf } from '../../../../lib/account-lists';
import { StandingNote } from '../../../../components/standing';
import { listingActions } from '../../../../lib/listing-actions';
import { allowedListingActions } from '../../../../lib/standing';
import { isUuid, type ListingSummary, type Page } from '../../../../lib/listing-api';
import { api } from '../../../../server/api';
import { hasViewings } from '../../../../lib/viewings';
import { pageContext } from '../../../../server/context';
import { loadHoliday } from '../../../../server/holiday';
import { requireUser } from '../../../../server/require-user';
import { actingStore, canListInStoreCategories } from '../../../../server/stores';

const TONES: Partial<Record<ListingStatus, 'trust' | 'accent' | 'primary'>> = {
  ACTIVE: 'trust',
  PENDING_REVIEW: 'accent',
  REJECTED: 'accent',
};

const isStatus = (value: unknown): value is ListingStatus =>
  (LISTING_STATUSES as readonly unknown[]).includes(value);

/** İlanlarım: durum sekmeleri, ilan satırları ve işlemler. */
export default async function MyListingsPage({
  searchParams,
}: PageProps<'/[locale]/account/listings'>) {
  const me = await requireUser('/account/listings');
  const query = await searchParams;
  const status = isStatus(query.status) ? query.status : undefined;
  const cursor = isUuid(query.cursor) ? query.cursor : undefined;
  const published = isStatus(query.published) ? query.published : undefined;
  const t = await getTranslations('web.myListings');
  const tSearch = await getTranslations('web.accountSearch');
  const tStatus = await getTranslations('listing.status');
  const tReject = await getTranslations('listing.rejectReasons');
  const tDigital = await getTranslations('web.digital');
  const tPoster = await getTranslations('web.poster');
  const tOffer = await getTranslations('web.favoriteOffer');
  const tViewings = await getTranslations('web.viewings');
  const tUpload = await getTranslations('web.bulkUpload');
  const tPrices = await getTranslations('web.priceSheet');
  const { locale, config, date } = await pageContext();
  // Mağaza adına çalışan (ADR-0058): stok ve doping sahibin işidir, bağlantılar gösterilmez.
  const acting = (await actingStore()) !== null;

  const q = listQuery(query.q);
  const params = new URLSearchParams(queryOf({ status, cursor, q }));
  const [list, counts, holiday, canUpload] = await Promise.all([
    api<Page<ListingSummary>>(`/v1/me/listings?${params.toString()}`),
    api<Partial<Record<ListingStatus, number>>>('/v1/me/listings/counts'),
    // Tatil hesabın sahibinindir; çalışan göremez (ADR-0136).
    acting ? null : loadHoliday(),
    // Toplu yükleme (ADR-0139) etkin mağazanın sahibinindir.
    acting ? false : canListInStoreCategories(),
  ]);
  const items = list.ok ? list.data.items : [];
  const total = counts.ok ? Object.values(counts.data).reduce((a, b) => a + (b ?? 0), 0) : 0;
  const now = new Date();
  const actionsOf = new Map(
    items.map((item) => [
      item.id,
      allowedListingActions(me.status, listingActions(item, config.listing, now)),
    ]),
  );
  const tabs = [undefined, ...LISTING_STATUSES.filter((s) => counts.ok && counts.data[s])];

  return (
    <Section title={t('title')} description={t('description')}>
      <StandingNote testId="my-listings-closed" />
      {published ? (
        <Alert tone="success" data-testid="published-notice">
          {published === 'ACTIVE' ? t('published.active') : t('published.review')}
        </Alert>
      ) : null}
      {holiday && (holiday.until || (holiday.enabled && holiday.listings > 0)) ? (
        <HolidayPanel holiday={holiday} returnDate={holiday.until ? date(holiday.until) : null} />
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label={t('tabs')} className="flex flex-wrap gap-1">
          {tabs.map((tab) => {
            const active = tab === status;
            return (
              <Link
                key={tab ?? 'all'}
                href={{ pathname: '/account/listings', query: queryOf({ status: tab, q }) }}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'rounded-full px-3 py-1 text-sm',
                  active ? 'bg-primary text-primary-foreground' : 'bg-muted hover:bg-muted/70',
                )}
              >
                {tab
                  ? t('tab', {
                      label: tStatus(tab),
                      count: counts.ok ? (counts.data[tab] ?? 0) : 0,
                    })
                  : t('tab', { label: t('all'), count: total })}
              </Link>
            );
          })}
        </nav>
        <div className="flex flex-wrap gap-2">
          {acting ? null : (
            <Link
              href="/account/sales"
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
              data-testid="sales-link"
            >
              {t('sales')}
            </Link>
          )}
          {canUpload ? (
            <Link
              href="/account/listings/prices"
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
              data-testid="price-sheet-link"
            >
              {tPrices('link')}
            </Link>
          ) : null}
          {canUpload ? (
            <Link
              href="/account/listings/upload"
              className={buttonVariants({ variant: 'info', size: 'sm' })}
              data-testid="bulk-upload-link"
            >
              {tUpload('link')}
            </Link>
          ) : null}
          <Link href="/post-listing" className={buttonVariants({ size: 'sm' })}>
            {t('new')}
          </Link>
        </div>
      </div>
      <ListSearch
        action={getPathname({ href: '/account/listings', locale })}
        q={q}
        placeholder={t('search')}
        hidden={{ status }}
        clearHref={
          q
            ? getPathname({
                href: { pathname: '/account/listings', query: queryOf({ status }) },
                locale,
              })
            : null
        }
      />
      {!list.ok ? <Alert tone="danger">{list.error.message}</Alert> : null}
      {list.ok && items.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground" data-testid="no-listings">
          {q ? tSearch('none') : t('empty')}
        </p>
      ) : null}
      {items.length > 0 ? (
        <BulkListings
          items={items.map((item) => ({
            id: item.id,
            title: item.title,
            priceMinor: item.price?.amountMinor ?? null,
            actions: actionsOf.get(item.id) ?? [],
          }))}
          currency={config.currency}
          locale={locale}
        >
          <ul className="flex flex-col divide-y divide-border" data-testid="my-listings">
            {items.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap gap-3 py-3 sm:flex-nowrap sm:py-4"
                data-status={item.status}
              >
                <div className="flex shrink-0 gap-3">
                  <BulkCheckbox id={item.id} label={t('bulk.select', { title: item.title })} />
                  {item.cover ? (
                    // Depodaki 320 px küçük görsel.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.cover}
                      alt=""
                      width={112}
                      height={112}
                      loading="lazy"
                      className="size-20 shrink-0 rounded-md bg-muted object-cover sm:size-28"
                    />
                  ) : (
                    <div aria-hidden className="size-20 shrink-0 rounded-md bg-muted sm:size-28" />
                  )}
                </div>
                <div className="flex min-w-0 flex-1 basis-40 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={TONES[item.status] ?? 'neutral'}>{tStatus(item.status)}</Badge>
                    <span className="text-xs text-muted-foreground">{item.category.name}</span>
                  </div>
                  {item.status === 'ACTIVE' || item.status === 'SOLD' ? (
                    <Link
                      href={{
                        pathname: '/listing/[slug]',
                        params: { slug: listingSlugParam(slugify(item.title), item.id) },
                      }}
                      className="truncate font-semibold hover:underline"
                      data-testid="my-listing-title"
                    >
                      {item.title}
                    </Link>
                  ) : (
                    <p className="truncate font-semibold" data-testid="my-listing-title">
                      {item.title}
                    </p>
                  )}
                  {item.price ? (
                    <p className="font-semibold text-accent">{formatMoney(item.price, locale)}</p>
                  ) : null}
                  <p className="text-xs text-muted-foreground">
                    {item.expiresAt
                      ? t('expires', { date: date(item.expiresAt) })
                      : t('updated', { date: date(item.updatedAt) })}
                  </p>
                  <div className="flex flex-wrap gap-x-4 gap-y-1">
                    {!acting && item.digital && item.digital.delivery !== 'ACCOUNT' ? (
                      <Link
                        href={{ pathname: '/account/listings/[id]/stock', params: { id: item.id } }}
                        className="text-sm text-primary hover:underline"
                        data-testid="listing-stock-link"
                      >
                        {item.digital.delivery === 'INSTANT'
                          ? tDigital('codes.manage')
                          : tDigital('stock.manage', { stock: item.digital.stock ?? 0 })}
                      </Link>
                    ) : null}
                    {!acting && !item.digital && item.storeStock ? (
                      <Link
                        href={{ pathname: '/account/listings/[id]/stock', params: { id: item.id } }}
                        className="text-sm text-primary hover:underline"
                        data-testid="listing-stock-link"
                      >
                        {item.storeStock.count === null
                          ? tDigital('stock.add')
                          : tDigital('stock.manage', { stock: item.storeStock.count })}
                      </Link>
                    ) : null}
                    {!acting && item.status === 'ACTIVE' ? (
                      <Link
                        href={{
                          pathname: '/account/listings/[id]/promote',
                          params: { id: item.id },
                        }}
                        className="text-sm font-medium text-accent hover:underline"
                        data-testid="listing-promote-link"
                      >
                        {t('promote')}
                      </Link>
                    ) : null}
                    {!acting && item.status === 'ACTIVE' && posterKind(item.category.key ?? '') ? (
                      <Link
                        href={{
                          pathname: '/account/listings/[id]/poster',
                          params: { id: item.id },
                        }}
                        className="text-sm font-medium text-info-foreground hover:underline"
                        data-testid="listing-poster-link"
                      >
                        {tPoster('link')}
                      </Link>
                    ) : null}
                    {!acting &&
                    item.status === 'ACTIVE' &&
                    hasViewings(config.viewings, [item.category.key ?? '']) ? (
                      <Link
                        href={{
                          pathname: '/account/listings/[id]/viewings',
                          params: { id: item.id },
                        }}
                        className="text-sm font-medium text-trust hover:underline"
                        data-testid="listing-viewings-link"
                      >
                        {tViewings('link')}
                      </Link>
                    ) : null}
                    {!acting &&
                    item.status === 'ACTIVE' &&
                    item.price &&
                    item.favorites > 0 &&
                    config.messaging.favoriteOffer.enabled ? (
                      <Link
                        href={{
                          pathname: '/account/listings/[id]/favorite-offer',
                          params: { id: item.id },
                        }}
                        className="text-sm font-medium text-trust hover:underline"
                        data-testid="listing-favorite-offer-link"
                      >
                        {tOffer('link', { count: item.favorites })}
                      </Link>
                    ) : null}
                  </div>
                  {item.status === 'REJECTED' && item.rejectCode ? (
                    <p className="text-xs text-danger">
                      {t('rejected', { reason: tReject(item.rejectCode) })}
                      {item.rejectReason ? ` ${item.rejectReason}` : null}
                    </p>
                  ) : null}
                </div>
                <div className="max-sm:w-full">
                  <MyListingActions
                    id={item.id}
                    status={item.status}
                    actions={actionsOf.get(item.id) ?? []}
                  />
                </div>
              </li>
            ))}
          </ul>
        </BulkListings>
      ) : null}
      {list.ok && list.data.nextCursor ? (
        <Link
          href={{
            pathname: '/account/listings',
            query: queryOf({ status, q, cursor: list.data.nextCursor }),
          }}
          className={buttonVariants({ variant: 'outline', className: 'self-center' })}
        >
          {t('more')}
        </Link>
      ) : null}
    </Section>
  );
}
