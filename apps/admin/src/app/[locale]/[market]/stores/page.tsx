import { Alert, Badge, Button, Card, Input } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { Pager, ViewNav } from '../../../../components/finance/view-nav';
import {
  CancelSubscriptionForm,
  ExtendSubscriptionForm,
} from '../../../../components/finance/store-forms';
import { NoAccess } from '../../../../components/shell';
import { Link } from '../../../../i18n/navigation';
import { periodText } from '../../../../lib/invoices';
import { marketSegment } from '../../../../lib/staff';
import {
  STORE_PURCHASE_STATUSES,
  STORE_VIEWS,
  storeFilter,
  storeQuery,
  type StorePurchaseStatus,
} from '../../../../lib/stores';
import { pageOf } from '../../../../lib/users';
import { formatters } from '../../../../server/format';
import { staffAccess } from '../../../../server/guard';
import { loadStorePurchases, loadSubscriptions } from '../../../../server/stores';

const TONES: Record<StorePurchaseStatus, 'trust' | 'accent' | 'neutral'> = {
  PAID: 'trust',
  PENDING: 'neutral',
  FAILED: 'accent',
};

/**
 * Mağaza abonelikleri (FINANCE, ADR-0057): etkin ve biten abonelikler (gerekçeli uzatma ve
 * iptal), abonelik satışları (durum ve ay süzgeci, toplam).
 */
export default async function StoresPage({
  params,
  searchParams,
}: PageProps<'/[locale]/[market]/stores'>) {
  const { market: segment } = await params;
  const access = await staffAccess(segment, 'FINANCE');
  if (!access.ok) return <NoAccess />;
  const query = await searchParams;
  const filter = storeFilter(query);
  const page = pageOf(query.page);
  const t = await getTranslations();
  const format = await formatters(access.market);
  const market = marketSegment(access.market);
  const base = `/${market}/stores`;
  const views = STORE_VIEWS.map((view) => ({
    key: view,
    href: `${base}${storeQuery({ view }, 0)}`,
    label: t(`admin.stores.view.${view}`),
    current: view === filter.view,
  }));
  const pageHref = (target: number) => `${base}${storeQuery(filter, target)}`;
  const planName = (plan: string) => t(`listing.stores.plans.${plan}.name` as never);
  const sellerLink = (sellerId: string) => (
    <Link
      href={`/${market}/users/${sellerId}`}
      className="self-start text-sm text-primary hover:underline"
    >
      {t('admin.stores.list.seller', { id: sellerId })}
    </Link>
  );

  const sales =
    filter.view === 'sales' ? await loadStorePurchases(access.market, filter, page) : null;
  const subscriptions =
    filter.view === 'sales' ? null : await loadSubscriptions(access.market, filter, page);
  const result = sales ?? subscriptions!;
  const pager = (hasMore: boolean) => (
    <Pager
      label={t('admin.users.pages')}
      previous={page > 0 ? { href: pageHref(page - 1), label: t('admin.users.previous') } : null}
      next={hasMore ? { href: pageHref(page + 1), label: t('admin.users.next') } : null}
    />
  );

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">{t('admin.stores.title')}</h1>
        <p className="text-muted-foreground">{t('admin.stores.body')}</p>
      </div>
      <ViewNav label={t('admin.stores.filter.view')} items={views} />
      {filter.view === 'sales' ? (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <ViewNav
            label={t('admin.stores.filter.status')}
            items={STORE_PURCHASE_STATUSES.map((status) => ({
              key: status,
              href: `${base}${storeQuery(
                {
                  view: 'sales',
                  ...(status === 'PAID' ? {} : { status }),
                  ...(filter.period ? { period: filter.period } : {}),
                },
                0,
              )}`,
              label: t(`admin.stores.status.${status}`),
              current: status === (filter.status ?? 'PAID'),
            }))}
          />
          <form method="get" className="flex items-end gap-2" data-testid="store-period">
            <input type="hidden" name="view" value="sales" />
            {filter.status ? <input type="hidden" name="status" value={filter.status} /> : null}
            <label className="flex flex-col gap-1 text-sm">
              <span>{t('admin.stores.filter.period')}</span>
              <Input type="month" name="period" defaultValue={filter.period ?? ''} />
            </label>
            <Button type="submit" variant="outline">
              {t('admin.stores.filter.apply')}
            </Button>
          </form>
        </div>
      ) : null}
      {!result.ok ? (
        <Alert tone="danger">{result.error.message}</Alert>
      ) : sales?.ok ? (
        <>
          <p className="font-semibold" data-testid="store-summary">
            {filter.period ? `${periodText(filter.period)} · ` : null}
            {t('admin.stores.summary', {
              count: sales.data.count,
              sum: format.money(sales.data.sum) ?? '',
            })}
          </p>
          {sales.data.items.length === 0 ? (
            <Card>
              <p className="text-muted-foreground">{t('admin.stores.list.empty')}</p>
            </Card>
          ) : (
            <ul className="flex flex-col gap-3" data-testid="store-sales">
              {sales.data.items.map((item) => (
                <li key={item.id}>
                  <Card className="flex flex-col gap-2 p-4" data-testid="store-sale">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={TONES[item.status]}>
                        {t(`admin.stores.status.${item.status}`)}
                      </Badge>
                      <Badge tone="neutral">{t(`admin.stores.method.${item.method}`)}</Badge>
                      {item.renewal ? (
                        <Badge tone="neutral">{t('admin.stores.list.renewal')}</Badge>
                      ) : null}
                      <span className="font-semibold tabular-nums">
                        {format.money(item.amount)}
                      </span>
                    </div>
                    <p className="font-medium">
                      {t('admin.stores.list.plan', {
                        plan: planName(item.plan),
                        months: item.months,
                      })}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {item.paidAt
                        ? t('admin.stores.list.paidAt', { date: format.dateTime(item.paidAt) })
                        : t('admin.stores.list.createdAt', {
                            date: format.dateTime(item.createdAt),
                          })}
                    </p>
                    {sellerLink(item.sellerId)}
                  </Card>
                </li>
              ))}
            </ul>
          )}
          {pager(sales.data.hasMore)}
        </>
      ) : subscriptions?.ok ? (
        <>
          <p className="font-semibold" data-testid="store-summary">
            {t('admin.stores.count', { count: subscriptions.data.count })}
          </p>
          {subscriptions.data.items.length === 0 ? (
            <Card>
              <p className="text-muted-foreground">{t('admin.stores.list.empty')}</p>
            </Card>
          ) : (
            <ul className="flex flex-col gap-3" data-testid="store-subscriptions">
              {subscriptions.data.items.map((item) => (
                <li key={item.id}>
                  <Card className="flex flex-col gap-3 p-4" data-testid="store-subscription">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={item.active ? 'trust' : 'neutral'}>
                        {t(item.active ? 'admin.stores.list.active' : 'admin.stores.list.ended')}
                      </Badge>
                      <span className="font-semibold">{planName(item.plan)}</span>
                      {item.autoRenew ? (
                        <Badge tone="neutral">{t('admin.stores.list.autoRenew')}</Badge>
                      ) : null}
                      {item.renewalFailed ? (
                        <Badge tone="accent">{t('admin.stores.list.renewalFailed')}</Badge>
                      ) : null}
                    </div>
                    <p className="font-medium">
                      {item.store
                        ? t('admin.stores.list.store', {
                            name: item.store.name,
                            slug: item.store.slug,
                          })
                        : t('admin.stores.list.noStore')}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {t('admin.stores.list.period', {
                        start: format.dateTime(item.startsAt),
                        end: format.dateTime(item.endsAt),
                      })}
                      {item.cancelledAt
                        ? ` · ${t('admin.stores.list.cancelledAt', { date: format.dateTime(item.cancelledAt) })}`
                        : null}
                    </p>
                    {sellerLink(item.sellerId)}
                    <div className="flex flex-wrap gap-4">
                      <div className="min-w-64 flex-1">
                        <ExtendSubscriptionForm market={market} id={item.id} />
                      </div>
                      {item.active ? (
                        <div className="min-w-64 flex-1">
                          <CancelSubscriptionForm market={market} id={item.id} />
                        </div>
                      ) : null}
                    </div>
                  </Card>
                </li>
              ))}
            </ul>
          )}
          {pager(subscriptions.data.hasMore)}
        </>
      ) : null}
    </div>
  );
}
