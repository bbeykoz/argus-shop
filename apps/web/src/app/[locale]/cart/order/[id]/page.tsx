import { formatMoney } from '@argus/i18n';
import { Alert, Badge, buttonVariants, Card } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { CancelGroupButton, PayGroupButton } from '../../../../../components/cart/pay-group-button';
import { Link } from '../../../../../i18n/navigation';
import { statusTone } from '../../../../../lib/orders';
import { loadCheckoutGroup } from '../../../../../server/cart';
import { pageContext } from '../../../../../server/context';
import { requireUser } from '../../../../../server/require-user';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.cart');
  return { title: t('group.orders'), robots: { index: false } };
}

const TONE = {
  PENDING: 'border-chart/40 bg-chart/10',
  PROCESSING: 'border-chart/40 bg-chart/10',
  PAID: 'border-trust/40 bg-trust/10',
  PARTIAL: 'border-warning-foreground/40 bg-warning',
  REFUNDED: 'border-warning-foreground/40 bg-warning',
  CANCELLED: 'border-border bg-muted',
  EXPIRED: 'border-border bg-muted',
} as const;
const GLYPH = {
  PENDING: '…',
  PROCESSING: '…',
  PAID: '✓',
  PARTIAL: '½',
  REFUNDED: '↺',
  CANCELLED: '×',
  EXPIRED: '×',
} as const;
const BACK_TO_CART: readonly string[] = ['CANCELLED', 'EXPIRED', 'PARTIAL', 'REFUNDED'];

/** Birlikte ödenen siparişler (giydirme d2): sonuç, her sipariş kendi sayfasına bağlı. */
export default async function CheckoutGroupPage({
  params,
}: PageProps<'/[locale]/cart/order/[id]'>) {
  const { id } = await params;
  await requireUser({ pathname: '/cart/order/[id]', params: { id } });
  const group = await loadCheckoutGroup(id);
  if (!group) notFound();
  const t = await getTranslations('web.cart');
  const tOrders = await getTranslations('web.orders');
  const { locale, dateTime } = await pageContext();
  const total = formatMoney(group.total, locale);

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5 px-4 py-8" data-testid="checkout-group">
      <section
        className={`flex flex-col items-center gap-2 rounded-2xl border px-6 py-8 text-center ${TONE[group.status]}`}
        data-testid="group-status"
        data-status={group.status}
      >
        <span
          aria-hidden
          className="flex h-14 w-14 items-center justify-center rounded-full bg-card-solid text-2xl font-extrabold"
        >
          {GLYPH[group.status]}
        </span>
        <h1 className="text-2xl font-bold">{t(`group.title.${group.status}`)}</h1>
        <p className="text-3xl font-extrabold tabular-nums text-price" data-testid="group-total">
          {total}
        </p>
        <p className="max-w-md text-sm text-muted-foreground">
          {t(`group.hint.${group.status}`, { date: dateTime(group.deadline) })}
        </p>
      </section>
      {group.refund && group.status !== 'REFUNDED' ? (
        <Alert tone="warning" role="status" data-testid="group-refund">
          {t('group.refund', { amount: formatMoney(group.refund, locale) })}
        </Alert>
      ) : null}
      {group.removed > 0 && (group.status === 'PENDING' || group.status === 'PAID') ? (
        <Alert tone="warning" role="status" data-testid="group-removed">
          {t(`group.removed.${group.status}`, { count: group.removed })}
        </Alert>
      ) : null}
      {group.declined ? (
        <Alert tone="danger" role="alert" data-testid="group-declined">
          {t('group.declined')}
        </Alert>
      ) : null}
      {group.status === 'PENDING' ? (
        <div className="flex flex-col gap-2">
          <PayGroupButton id={group.id} label={tOrders('checkout.pay', { amount: total })} />
          <CancelGroupButton id={group.id} testId="group-cancel" />
        </div>
      ) : null}
      <Card className="flex flex-col gap-3">
        <h2 className="font-semibold">{t('group.orders')}</h2>
        <ul className="divide-y divide-border">
          {group.orders.map((order) => (
            <li key={order.id} className="py-3 first:pt-0 last:pb-0">
              <Link
                href={{ pathname: '/account/orders/[id]', params: { id: order.id } }}
                className="flex flex-wrap items-center gap-3 hover:underline"
                data-testid="group-order"
              >
                <span className="min-w-0 flex-1 font-medium">{order.listing.title}</span>
                <span className="text-sm tabular-nums">
                  {formatMoney(order.amounts.buyerTotal, locale)}
                </span>
                <Badge tone={statusTone(order.status)}>{tOrders(`status.${order.status}`)}</Badge>
              </Link>
            </li>
          ))}
        </ul>
      </Card>
      {BACK_TO_CART.includes(group.status) || group.removed > 0 ? (
        <Link href="/cart" className={buttonVariants({ variant: 'outline' })}>
          {t('group.backToCart')}
        </Link>
      ) : null}
    </div>
  );
}
