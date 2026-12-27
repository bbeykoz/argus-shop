import { formatMoney } from '@argus/i18n';
import { Badge, buttonVariants, cn } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { OrderThumb } from '../../../../components/orders/order-thumb';
import { Section } from '../../../../components/page-shell';
import { Link } from '../../../../i18n/navigation';
import {
  CLOSED_STATUSES,
  needsAttention,
  statusTone,
  type OrderRole,
} from '../../../../lib/orders';
import { pageContext } from '../../../../server/context';
import { loadOrders } from '../../../../server/orders';
import { requireUser } from '../../../../server/require-user';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.orders');
  return { title: t('list.title'), robots: { index: false } };
}

const ROLES: readonly OrderRole[] = ['buyer', 'seller'];

/** Siparişlerim: aldıklarım ve sattıklarım (Faz 5f). */
export default async function OrdersPage({ searchParams }: PageProps<'/[locale]/account/orders'>) {
  await requireUser('/account/orders');
  const query = await searchParams;
  const role: OrderRole = query.role === 'seller' ? 'seller' : 'buyer';
  const cursor = typeof query.cursor === 'string' ? query.cursor : undefined;
  const t = await getTranslations('web.orders');
  const { locale, date } = await pageContext();
  const page = await loadOrders(role, cursor);

  return (
    <Section title={t('list.title')} description={t('list.description')}>
      <nav aria-label={t('list.tabs')} className="flex gap-1">
        {ROLES.map((tab) => (
          <Link
            key={tab}
            href={{ pathname: '/account/orders', query: tab === 'seller' ? { role: tab } : {} }}
            aria-current={tab === role ? 'page' : undefined}
            className={cn(
              'rounded-full px-3 py-1 text-sm',
              tab === role ? 'bg-primary text-primary-foreground' : 'bg-muted hover:bg-muted/70',
            )}
            data-testid={`orders-tab-${tab}`}
          >
            {t(`list.role.${tab}`)}
          </Link>
        ))}
      </nav>
      {page.items.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="orders-empty">
          {t(`list.empty.${role}`)}
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-border" data-testid="orders-list">
          {page.items.map((order) => (
            <li key={order.id}>
              <Link
                href={{ pathname: '/account/orders/[id]', params: { id: order.id } }}
                className={cn(
                  'flex flex-wrap items-center gap-3 rounded-lg p-2 hover:bg-muted/50 sm:gap-4',
                  CLOSED_STATUSES.includes(order.status) && 'opacity-70',
                )}
                data-testid="order-row"
              >
                <OrderThumb cover={order.listing.cover} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="line-clamp-2 font-medium">{order.listing.title}</span>
                  <span className="text-xs text-muted-foreground">
                    {date(order.createdAt)} · {t(`fulfillment.${order.fulfillment}`)}
                  </span>
                </span>
                <span className="flex flex-wrap items-center gap-2 max-sm:w-full max-sm:pl-19">
                  <span className="text-sm font-semibold">
                    {formatMoney(
                      role === 'buyer' ? order.amounts.buyerTotal : order.amounts.sellerNet,
                      locale,
                    )}
                  </span>
                  <Badge tone={statusTone(order.status)}>{t(`status.${order.status}`)}</Badge>
                  {needsAttention(order.actions) ? (
                    <Badge tone="accent">{t('list.actionNeeded')}</Badge>
                  ) : null}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {page.nextCursor ? (
        <Link
          href={{
            pathname: '/account/orders',
            query: { ...(role === 'seller' ? { role } : {}), cursor: page.nextCursor },
          }}
          className={buttonVariants({ variant: 'outline' })}
        >
          {t('list.more')}
        </Link>
      ) : null}
    </Section>
  );
}
