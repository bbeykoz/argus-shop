import { formatMoney } from '@argus/i18n';
import { Alert, Badge, Card } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { HandoverCodeCard } from '../../../../../components/orders/handover-code';
import { HandoverEntry } from '../../../../../components/orders/handover-entry';
import { OrderActions } from '../../../../../components/orders/order-actions';
import { OrderProgress } from '../../../../../components/orders/order-progress';
import { ShipForm } from '../../../../../components/orders/ship-form';
import { Link } from '../../../../../i18n/navigation';
import { statusTone, type OrderDetail } from '../../../../../lib/orders';
import { pageContext } from '../../../../../server/context';
import { loadHandoverCode, loadOrder, loadPlaceChain } from '../../../../../server/orders';
import { requireUser } from '../../../../../server/require-user';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.orders');
  return { title: t('detail.title'), robots: { index: false } };
}

/** Bulunulan aşamanın süresi: ödeme, kargolama, otomatik iade veya onay. */
function activeDeadline(order: OrderDetail): { key: string; at: string } | null {
  const { status, fulfillment, deadlines } = order;
  if (status === 'PENDING_PAYMENT' && deadlines.payment)
    return { key: 'payment', at: deadlines.payment };
  if (status === 'PAID' && fulfillment === 'PICKUP' && deadlines.autoRefund) {
    return { key: 'pickup', at: deadlines.autoRefund };
  }
  if ((status === 'PAID' || status === 'AWAITING_SHIPMENT') && deadlines.ship) {
    return { key: 'ship', at: deadlines.ship };
  }
  if (status === 'DELIVERED' && deadlines.approve) return { key: 'approve', at: deadlines.approve };
  return null;
}

/** Sipariş ayrıntısı (Faz 5f): ilerleme, süre, işlemler, tutar, kargo, adres ve geçmiş. */
export default async function OrderPage({ params }: PageProps<'/[locale]/account/orders/[id]'>) {
  const { id } = await params;
  await requireUser({ pathname: '/account/orders/[id]', params: { id } });
  const order = await loadOrder(id);
  if (!order) notFound();
  const t = await getTranslations('web.orders');
  const { locale, config, dateTime } = await pageContext();
  const money = (m: Parameters<typeof formatMoney>[0]) => formatMoney(m, locale);
  const seller = order.role === 'seller';
  const cod = order.fulfillment === 'CASH_ON_DELIVERY';
  const [handover, places] = await Promise.all([
    order.actions.includes('handoverCode') ? loadHandoverCode(order.id) : null,
    loadPlaceChain(order.address?.placeId),
  ]);
  const deadline = activeDeadline(order);
  const a = order.amounts;

  return (
    <div className="flex flex-col gap-4" data-testid="order-page">
      <Card className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-col">
            <span className="text-xs text-muted-foreground">
              {t(`list.role.${order.role}`)} · {t(`fulfillment.${order.fulfillment}`)}
            </span>
            <h1 className="text-xl font-bold">{order.listing.title}</h1>
          </div>
          <Badge tone={statusTone(order.status)} data-testid="order-status">
            {t(`status.${order.status}`)}
          </Badge>
        </div>
        <OrderProgress fulfillment={order.fulfillment} status={order.status} />
        {deadline ? (
          <p className="text-sm" data-testid="order-deadline">
            {t(`deadline.${deadline.key}.${order.role}`, { date: dateTime(deadline.at) })}
          </p>
        ) : null}
        {order.status === 'DISPUTED' ? <Alert tone="warning">{t('detail.disputed')}</Alert> : null}
      </Card>

      {order.actions.includes('ship') ? (
        <ShipForm
          orderId={order.id}
          carriers={cod ? config.cashOnDelivery.carriers : config.shipping.carriers}
          platformOnly={cod}
        />
      ) : null}
      {handover ? <HandoverCodeCard orderId={order.id} code={handover} /> : null}
      {order.actions.includes('handover') ? <HandoverEntry orderId={order.id} /> : null}
      <OrderActions orderId={order.id} actions={order.actions} />

      <Card className="flex flex-col gap-2">
        <h2 className="font-semibold">{t('detail.amounts')}</h2>
        <dl
          className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm"
          data-testid="order-amounts"
        >
          <dt>{t('amounts.item')}</dt>
          <dd className="text-right">{money(a.item)}</dd>
          {seller ? (
            <>
              <dt>{t('amounts.commission')}</dt>
              <dd className="text-right">−{money(a.sellerCommission)}</dd>
              {a.sellerShipping.amountMinor > 0 ? (
                <>
                  <dt>{t('amounts.shipping')}</dt>
                  <dd className="text-right">−{money(a.sellerShipping)}</dd>
                </>
              ) : null}
              <dt className="border-t border-border pt-2 font-semibold">{t('amounts.net')}</dt>
              <dd className="border-t border-border pt-2 text-right font-bold">
                {money(a.sellerNet)}
              </dd>
            </>
          ) : (
            <>
              {a.shipping.amountMinor > 0 || a.shippingPayer === 'SELLER' ? (
                <>
                  <dt>{t('amounts.shipping')}</dt>
                  <dd className="text-right">
                    {a.shippingPayer === 'SELLER' ? t('amounts.freeShipping') : money(a.shipping)}
                  </dd>
                </>
              ) : null}
              {a.buyerServiceFee.amountMinor > 0 ? (
                <>
                  <dt>{t('amounts.serviceFee')}</dt>
                  <dd className="text-right">{money(a.buyerServiceFee)}</dd>
                </>
              ) : null}
              <dt className="border-t border-border pt-2 font-semibold">{t('amounts.total')}</dt>
              <dd className="border-t border-border pt-2 text-right font-bold">
                {money(a.buyerTotal)}
              </dd>
            </>
          )}
        </dl>
      </Card>

      {order.shipment ? (
        <Card className="flex flex-col gap-2" data-testid="order-shipment">
          <h2 className="font-semibold">{t('detail.shipment')}</h2>
          <p className="text-sm">
            {t(`carriers.${order.shipment.carrier}`)} · {t(`shipment.${order.shipment.status}`)}
          </p>
          {order.shipment.shipmentCode ? (
            <p className="text-sm">
              {t('detail.shipmentCode')}:{' '}
              <span className="font-mono font-semibold" data-testid="shipment-code">
                {order.shipment.shipmentCode}
              </span>
            </p>
          ) : null}
          {order.shipment.trackingNumber ? (
            <p className="text-sm">
              {t('detail.trackingNumber')}:{' '}
              <span className="font-mono" data-testid="tracking-number">
                {order.shipment.trackingNumber}
              </span>
            </p>
          ) : null}
          {order.shipment.labelUrl ? (
            <a
              href={order.shipment.labelUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm text-primary hover:underline"
            >
              {t('detail.label')}
            </a>
          ) : null}
          {order.shipment.events.length > 0 ? (
            <ol className="flex flex-col gap-1 border-l border-border pl-3 text-sm">
              {order.shipment.events.map((e) => (
                <li key={`${e.status}-${e.occurredAt}`}>
                  <span className="font-medium">{t(`shipment.${e.status}`)}</span>
                  <span className="text-muted-foreground">
                    {' '}
                    · {dateTime(e.occurredAt)}
                    {e.location ? ` · ${e.location}` : ''}
                  </span>
                </li>
              ))}
            </ol>
          ) : null}
        </Card>
      ) : null}

      {order.address ? (
        <Card className="flex flex-col gap-1 text-sm" data-testid="order-address">
          <h2 className="font-semibold">{t('detail.address')}</h2>
          <p>{order.address.fullName}</p>
          <p>{order.address.phone}</p>
          {order.address.kind === 'POINT' ? (
            <p>
              {order.address.carrier ? t(`carriers.${order.address.carrier}`) : null} ·{' '}
              {t('detail.point', { code: order.address.pointCode ?? '' })}
            </p>
          ) : (
            <>
              <p>{[order.address.line, order.address.neighborhood].filter(Boolean).join(', ')}</p>
              <p>
                {[...places]
                  .reverse()
                  .map((p) => p.name)
                  .join(', ')}
                {order.address.postalCode ? ` ${order.address.postalCode}` : ''}
              </p>
            </>
          )}
        </Card>
      ) : null}

      <Card className="flex flex-col gap-2">
        <h2 className="font-semibold">{t('detail.history')}</h2>
        <ol className="flex flex-col gap-1 text-sm" data-testid="order-events">
          <li>
            {t('events.created')}
            <span className="text-muted-foreground"> · {dateTime(order.createdAt)}</span>
          </li>
          {order.events.map((e) => (
            <li key={`${e.event}-${e.createdAt}`}>
              {t(`events.${e.event}`)}
              <span className="text-muted-foreground"> · {dateTime(e.createdAt)}</span>
            </li>
          ))}
        </ol>
      </Card>

      <Link href="/account/orders" className="text-sm text-primary hover:underline">
        ← {t('detail.back')}
      </Link>
    </div>
  );
}
