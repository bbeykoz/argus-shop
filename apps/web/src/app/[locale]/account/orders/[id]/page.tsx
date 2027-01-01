import { formatMoney } from '@argus/i18n';
import { Alert, Badge, buttonVariants, Card } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { AccountForm } from '../../../../../components/digital/account-form';
import { AccountRevealCard } from '../../../../../components/digital/account-reveal';
import { CodeReveal } from '../../../../../components/digital/code-reveal';
import { DeliveryDetailsCard } from '../../../../../components/digital/delivery-details';
import { ManualDeliveryForm } from '../../../../../components/digital/manual-delivery-form';
import { OrderChat } from '../../../../../components/digital/order-chat';
import { OrderThumb } from '../../../../../components/orders/order-thumb';
import { RecoveryReport } from '../../../../../components/digital/recovery-report';
import { HandoverCodeCard } from '../../../../../components/orders/handover-code';
import { HandoverEntry } from '../../../../../components/orders/handover-entry';
import { AppointmentForm } from '../../../../../components/orders/appointment-form';
import { OrderActions } from '../../../../../components/orders/order-actions';
import { OrderProgress } from '../../../../../components/orders/order-progress';
import { ShipForm } from '../../../../../components/orders/ship-form';
import { Link } from '../../../../../i18n/navigation';
import { reschedulesLeft, toLocalInput } from '../../../../../lib/appointment';
import { listPrice } from '../../../../../lib/coupons';
import { activeDeadline, statusTone } from '../../../../../lib/orders';
import { pageContext } from '../../../../../server/context';
import { loadDeliveryDetails, loadOrderChat } from '../../../../../server/digital';
import { loadHandoverCode, loadOrder, loadPlaceChain } from '../../../../../server/orders';
import { requireUser } from '../../../../../server/require-user';
import { PhishingNotice } from '../../../../../components/phishing-notice';
import { ReplyForm } from '../../../../../components/reviews/reply-form';
import { ReviewForm } from '../../../../../components/reviews/review-form';
import { ReviewPhotos } from '../../../../../components/reviews/review-photos';
import { Stars } from '../../../../../components/reviews/stars';
import { loadOrderReview } from '../../../../../server/reviews';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.orders');
  return { title: t('detail.title'), robots: { index: false } };
}

/**
 * Sipariş ayrıntısı (Faz 5f): ilerleme, süre, işlemler, tutar, kargo, adres ve geçmiş. Dijital
 * siparişte (Faz 6g) kodlar, elle teslim, hesap devri ve aracılı devrin sohbeti.
 */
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
  const digital = order.digital;
  const can = {
    codes: order.actions.includes('codes'),
    deliver: order.actions.includes('deliver'),
    deliverAccount: order.actions.includes('deliverAccount'),
    account: order.actions.includes('account'),
    checklist: order.actions.includes('checklist'),
    recovery: order.actions.includes('recovery'),
    chat: order.actions.includes('chat'),
  };
  const manual = digital?.delivery === 'MANUAL' && order.status !== 'PENDING_PAYMENT';
  const closed = order.status === 'COMPLETED' || order.status === 'REFUNDED';
  const [handover, places, delivery, chat, review] = await Promise.all([
    order.actions.includes('handoverCode') ? loadHandoverCode(order.id) : null,
    loadPlaceChain(order.address?.placeId),
    manual ? loadDeliveryDetails(order.id) : null,
    can.chat ? loadOrderChat(order.id) : null,
    // Puan ve yorum (Faz 8i): yalnızca kapanmış siparişte.
    closed ? loadOrderReview(order.id) : null,
  ]);
  const tReviews = await getTranslations('web.reviews');
  const awaitingSupport =
    digital?.mediated === true && order.status === 'PAID' && !digital.mediationVerifiedAt;
  const payout = digital?.payout ?? null;
  const deadline = activeDeadline(order);
  const a = order.amounts;
  // Kapora (Faz 8h): randevu kartı iki tarafa, form satıcıya.
  const appointment = order.appointment;
  const deposit = order.fulfillment === 'DEPOSIT';
  const now = new Date();
  const latest = new Date(
    new Date(order.paidAt ?? order.createdAt).getTime() +
      config.deposit.maxAppointmentDays * 86_400_000,
  );

  return (
    <div className="flex flex-col gap-4" data-testid="order-page">
      <PhishingNotice />
      <Card className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-4">
            <OrderThumb cover={order.listing.cover} className="size-20 rounded-xl" />
            <div className="flex min-w-0 flex-col">
              <span className="text-xs text-muted-foreground">
                {t(`list.role.${order.role}`)} · {t(`fulfillment.${order.fulfillment}`)}
              </span>
              <h1 className="text-xl font-bold [overflow-wrap:anywhere]">{order.listing.title}</h1>
            </div>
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

      {review?.enabled && (review.canWrite || review.review) ? (
        <Card className="flex flex-col gap-3" data-testid="order-review">
          <h2 className="font-semibold">{tReviews(`order.title.${review.role}`)}</h2>
          {review.review ? (
            <div className="flex flex-col gap-2" data-testid="order-review-current">
              <Stars
                rating={review.review.rating}
                label={tReviews('starsLabel', { value: review.review.rating })}
                testId="order-review-stars"
              />
              {review.review.comment ? (
                <p lang={review.review.locale} className="whitespace-pre-line text-sm">
                  {review.review.comment}
                </p>
              ) : null}
              <ReviewPhotos
                photos={review.review.photos}
                label={tReviews('photos.label')}
                testId="order-review-photos"
              />
              {review.review.status === 'PENDING' ? (
                <Alert tone="info" data-testid="order-review-pending">
                  {tReviews('order.pending')}
                </Alert>
              ) : null}
              {review.review.status === 'HIDDEN' ? (
                <Alert tone="warning" data-testid="order-review-hidden">
                  {tReviews('order.hidden')}
                </Alert>
              ) : null}
              {review.review.reply ? (
                <div
                  className="rounded-md border-l-4 border-primary bg-muted p-3 text-sm"
                  data-testid="order-review-reply"
                >
                  <p className="text-xs font-semibold">{tReviews('sellerReply')}</p>
                  <p className="whitespace-pre-line">{review.review.reply}</p>
                </div>
              ) : null}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              {tReviews('order.invite', { date: dateTime(review.deadline ?? order.createdAt) })}
            </p>
          )}
          {review.canWrite ? (
            <ReviewForm
              orderId={order.id}
              current={null}
              commentMax={config.reviews.commentMax}
              photosMax={config.reviews.photosMax}
              hint={tReviews('order.public')}
            />
          ) : null}
          {review.review && review.editableUntil ? (
            <details data-testid="order-review-edit">
              <summary className="cursor-pointer text-sm font-medium text-primary">
                {tReviews('order.edit', { date: dateTime(review.editableUntil) })}
              </summary>
              <div className="mt-3">
                <ReviewForm
                  orderId={order.id}
                  current={review.review}
                  commentMax={config.reviews.commentMax}
                  photosMax={config.reviews.photosMax}
                  hint={tReviews('order.editHint')}
                />
              </div>
            </details>
          ) : null}
          {review.canReply && review.review ? (
            <ReplyForm reviewId={review.review.id} max={config.reviews.replyMax} />
          ) : null}
        </Card>
      ) : null}

      {appointment && order.status !== 'PENDING_PAYMENT' ? (
        <Card className="flex flex-col gap-2" data-testid="appointment-card">
          <h2 className="font-semibold">{t('appointment.title')}</h2>
          {appointment.at && appointment.kind ? (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-muted-foreground">{t('appointment.kind')}</dt>
              <dd data-testid="appointment-kind">{t(`appointment.kinds.${appointment.kind}`)}</dd>
              <dt className="text-muted-foreground">{t('appointment.at')}</dt>
              <dd data-testid="appointment-at">{dateTime(appointment.at)}</dd>
              <dt className="text-muted-foreground">{t('appointment.note')}</dt>
              <dd data-testid="appointment-note">{appointment.note}</dd>
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">
              {t(`appointment.pending.${order.role}`)}
            </p>
          )}
          <p className="text-xs text-muted-foreground">{t(`appointment.rules.${order.role}`)}</p>
        </Card>
      ) : null}
      {appointment && order.actions.includes('appointment') ? (
        <AppointmentForm
          orderId={order.id}
          current={appointment}
          min={toLocalInput(now, config.timeZone)}
          max={toLocalInput(latest, config.timeZone)}
          currentLocal={
            appointment.at ? toLocalInput(new Date(appointment.at), config.timeZone) : null
          }
          left={reschedulesLeft(appointment, config.deposit.maxReschedules)}
        />
      ) : null}

      {order.actions.includes('ship') ? (
        <ShipForm
          orderId={order.id}
          carriers={cod ? config.cashOnDelivery.carriers : config.shipping.carriers}
          platformOnly={cod}
        />
      ) : null}
      {handover ? <HandoverCodeCard orderId={order.id} code={handover} /> : null}
      {can.codes ? (
        <CodeReveal orderId={order.id} viewedAt={digital?.codesViewedAt ?? null} />
      ) : null}
      {delivery ? <DeliveryDetailsCard details={delivery} /> : null}
      {can.deliver ? (
        <ManualDeliveryForm orderId={order.id} maxProofs={config.digital.proofs.max} />
      ) : null}
      {awaitingSupport ? (
        <Alert tone="info" data-testid="mediation-status">
          {t(
            `digital.mediation.${digital?.accountSubmittedAt ? 'verifying' : 'waitingSeller'}.${order.role}`,
          )}
        </Alert>
      ) : null}
      {can.deliverAccount ? (
        <AccountForm
          orderId={order.id}
          mediated={digital?.mediated ?? false}
          resubmit={Boolean(digital?.accountSubmittedAt)}
        />
      ) : null}
      {can.account ? (
        <AccountRevealCard
          orderId={order.id}
          checklistOpen={can.checklist}
          checklistConfirmedAt={digital?.checklistConfirmedAt ?? null}
        />
      ) : null}
      {can.recovery && payout?.releaseAt ? (
        <RecoveryReport orderId={order.id} releaseAt={dateTime(payout.releaseAt)} />
      ) : null}
      {order.payoutReview ? (
        <Alert tone="info" data-testid="payout-review">
          {t('detail.payoutReview')}
        </Alert>
      ) : null}
      {seller && payout ? (
        <Alert tone={payout.heldAt ? 'warning' : 'info'} data-testid="payout-status">
          {payout.heldAt
            ? t('digital.payout.held')
            : payout.releasedAt
              ? t('digital.payout.released', { date: dateTime(payout.releasedAt) })
              : t('digital.payout.pending', {
                  date: dateTime(payout.releaseAt ?? order.createdAt),
                })}
        </Alert>
      ) : null}
      {chat ? (
        <OrderChat orderId={order.id} initial={chat} locale={locale} timeZone={config.timeZone} />
      ) : null}
      {order.actions.includes('handover') ? <HandoverEntry orderId={order.id} /> : null}
      <OrderActions
        orderId={order.id}
        actions={order.actions}
        checkoutGroupId={order.checkoutGroupId}
        fromOffer={order.fromOffer}
        deposit={deposit}
      />
      {order.dispute || order.actions.includes('issueReported') ? (
        <Link
          href={{ pathname: '/account/orders/[id]/dispute', params: { id: order.id } }}
          className={buttonVariants({ variant: order.dispute ? 'outline' : 'ghost' })}
          data-testid={order.dispute ? 'order-dispute-link' : 'order-report-issue'}
        >
          {order.dispute ? t('detail.viewDispute') : t('actions.report')}
        </Link>
      ) : null}
      <Link
        href={{ pathname: '/account/support/new', query: { order: order.id } }}
        className="text-sm text-primary hover:underline"
        data-testid="order-support"
      >
        {t('detail.support')}
      </Link>

      <Card className="flex flex-col gap-2">
        <h2 className="font-semibold">{t('detail.amounts')}</h2>
        <dl
          className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm"
          data-testid="order-amounts"
        >
          {order.quantity > 1 ? (
            <>
              <dt>{t('amounts.quantity')}</dt>
              <dd className="text-right" data-testid="order-quantity">
                {order.quantity}
              </dd>
            </>
          ) : null}
          <dt>{deposit ? t('amounts.deposit') : t('amounts.item')}</dt>
          <dd className="text-right">{money(listPrice(a))}</dd>
          {a.multiBuy.amountMinor > 0 ? (
            <>
              <dt>{t('amounts.multiBuy')}</dt>
              <dd className="text-right" data-testid="order-multi-buy">
                −{money(a.multiBuy)}
              </dd>
            </>
          ) : null}
          {a.discount.amountMinor > 0 && (!seller || a.discountSource === 'STORE') ? (
            <>
              <dt>{t('amounts.coupon')}</dt>
              <dd className="text-right" data-testid="order-discount">
                −{money(a.discount)}
              </dd>
            </>
          ) : null}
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
