import { Alert, Badge, Card, cn } from '@argus/ui';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { ActionButton } from '../../../../../components/action-button';
import { DecisionForm } from '../../../../../components/disputes/decision-form';
import { NoAccess } from '../../../../../components/shell';
import { Link } from '../../../../../i18n/navigation';
import { isDisputeOf } from '../../../../../lib/disputes';
import { chronological } from '../../../../../lib/mediation';
import type { ReportedMessage } from '../../../../../lib/moderation';
import { marketSegment } from '../../../../../lib/staff';
import { claimDisputeAction, releaseDisputeAction } from '../../../../../server/actions/disputes';
import { loadArbitration } from '../../../../../server/disputes';
import { formatters } from '../../../../../server/format';
import { staffAccess } from '../../../../../server/guard';

/**
 * Uyuşmazlık incelemesi (ARBITER, ADR-0046): iki tarafın açıklaması ve kanıtı, ilan sohbeti
 * (aracılı siparişte sipariş sohbeti), kargo hareketleri ve tutarlar yan yana; karar formu
 * uyuşmazlığı üstlenen hakeme açıktır. Taraflar yalnızca rolleriyle görünür.
 */
export default async function ArbitrationPage({
  params,
}: PageProps<'/[locale]/[market]/disputes/[id]'>) {
  const { market: segment, id } = await params;
  const access = await staffAccess(segment, 'ARBITER');
  if (!access.ok) return <NoAccess />;
  if (!isDisputeOf(id, access.market)) notFound();
  const t = await getTranslations();
  const format = await formatters(access.market);
  const result = await loadArbitration(access.market, id);
  if (!result.ok) {
    if (result.error.status === 404) notFound();
    return <Alert tone="danger">{result.error.message}</Alert>;
  }
  const d = result.data;
  const base = `/${marketSegment(access.market)}/disputes`;
  const party = (side: 'BUYER' | 'SELLER' | 'STAFF' | null) =>
    side === 'STAFF' || side === null
      ? t('admin.disputes.system')
      : t(`digital.chat.sides.${side}`);

  const content = (message: ReportedMessage) => {
    if (message.redacted) {
      return <span className="italic opacity-80">{t('web.messages.redacted')}</span>;
    }
    if (message.kind === 'OFFER' && message.offer) {
      return t('admin.messageReports.offer', {
        amount: format.money(message.offer.amount) ?? '',
        status: t(
          `web.messages.offerStatus.${message.offer.status}` as 'web.messages.offerStatus.PENDING',
        ),
      });
    }
    if (message.kind === 'PHOTO' && message.photo) {
      return (
        <a href={message.photo.full} target="_blank" rel="noopener noreferrer">
          {/* eslint-disable-next-line @next/next/no-img-element -- imzalı, süreli adres */}
          <img src={message.photo.thumb} alt="" className="max-h-48 rounded-md" />
        </a>
      );
    }
    if (message.kind === 'SYSTEM') {
      return (
        <span className="text-muted-foreground">
          {message.systemCode
            ? t(`web.messages.system.${message.systemCode}` as 'web.messages.system.offerAccepted')
            : null}
        </span>
      );
    }
    return <span className="whitespace-pre-wrap break-words">{message.body}</span>;
  };

  const statement = (title: string, text: string | null) =>
    text ? (
      <div className="flex flex-col gap-1">
        <h3 className="text-sm font-semibold">{title}</h3>
        <p className="whitespace-pre-wrap break-words text-sm">{text}</p>
      </div>
    ) : null;

  const limits = [
    t('admin.disputes.limits.maxRefund', { amount: format.money(d.limits.maxRefund) ?? '' }),
    d.limits.returnShipping.amountMinor > 0
      ? t('admin.disputes.limits.returnShipping', {
          amount: format.money(d.limits.returnShipping) ?? '',
        })
      : null,
    d.limits.canSendBack
      ? t('admin.disputes.limits.sendBack', {
          amount: format.money(d.limits.sendBackShipping) ?? '',
        })
      : null,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="flex flex-col gap-6" data-testid="dispute-detail">
      <div className="flex flex-col gap-1">
        <Link href={base} className="text-sm text-primary hover:underline">
          {t('admin.disputes.back')}
        </Link>
        <h1 className="text-2xl font-bold">{d.listingTitle}</h1>
        <div className="flex flex-wrap gap-2">
          <Badge tone="neutral">
            {t(`dispute.reasons.${d.reason}` as 'dispute.reasons.DAMAGED')}
          </Badge>
          {d.escalation ? (
            <Badge tone="accent">{t(`admin.disputes.escalation.${d.escalation}`)}</Badge>
          ) : null}
          <Badge tone="neutral" data-testid="dispute-status">
            {t(`admin.disputes.status.${d.status}` as 'admin.disputes.status.IN_ARBITRATION')}
          </Badge>
        </div>
        <p className="text-sm text-muted-foreground">{t('admin.disputes.auditNotice')}</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="flex flex-col gap-6">
          <Card className="flex flex-col gap-4">
            <h2 className="text-lg font-semibold">{t('admin.disputes.statements')}</h2>
            {statement(t('admin.disputes.buyerStatement'), d.description || null)}
            {statement(t('admin.disputes.sellerStatement'), d.sellerStatement)}
            {d.appeal
              ? statement(
                  t('admin.disputes.appealBy', { party: party(d.appeal.by) }),
                  d.appeal.statement,
                )
              : null}
            {d.decision ? (
              <div className="flex flex-col gap-1 rounded-md border border-border p-3 text-sm">
                <h3 className="font-semibold">
                  {t('admin.disputes.previousDecision', {
                    outcome: t(`admin.disputes.outcome.${d.decision.outcome}`),
                  })}
                </h3>
                {d.decision.refund ? <p>{format.money(d.decision.refund)}</p> : null}
                <p className="whitespace-pre-wrap break-words">{d.decision.reason}</p>
              </div>
            ) : null}
          </Card>

          <Card className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold">{t('admin.disputes.evidence')}</h2>
            {d.evidence.length === 0 ? (
              <p className="text-muted-foreground">{t('admin.disputes.noEvidence')}</p>
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2" data-testid="dispute-evidence">
                {d.evidence.map((e) => (
                  <li key={e.url} className="flex flex-col gap-1 text-sm">
                    <span className="text-xs text-muted-foreground">
                      {party(e.party)} · {format.dateTime(e.createdAt)}
                    </span>
                    {e.kind === 'IMAGE' ? (
                      <a href={e.url} target="_blank" rel="noopener noreferrer">
                        {/* eslint-disable-next-line @next/next/no-img-element -- imzalı, süreli adres */}
                        <img src={e.url} alt="" className="max-h-56 rounded-md" />
                      </a>
                    ) : (
                      <video
                        src={e.url}
                        controls
                        preload="metadata"
                        className="max-h-56 rounded-md"
                      />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold">{t('admin.disputes.conversation')}</h2>
            {d.messages.length === 0 ? (
              <p className="text-muted-foreground">{t('admin.disputes.noMessages')}</p>
            ) : (
              <ol className="flex flex-col gap-2" data-testid="dispute-messages">
                {d.messages.map((message) => (
                  <li
                    key={message.id}
                    className="flex flex-col gap-1 rounded-md border border-border p-2 text-sm"
                  >
                    <span className="text-xs text-muted-foreground">
                      {party(message.side)} · {format.dateTime(message.createdAt)}
                    </span>
                    {content(message)}
                  </li>
                ))}
              </ol>
            )}
            {d.orderChat ? (
              <>
                <h3 className="text-sm font-semibold">{t('admin.disputes.orderChat')}</h3>
                <ol className="flex flex-col gap-2">
                  {chronological(d.orderChat).map((message) => (
                    <li
                      key={message.id}
                      className="flex flex-col gap-1 rounded-md border border-border p-2 text-sm"
                    >
                      <span className="text-xs text-muted-foreground">
                        {message.side
                          ? t(`digital.chat.sides.${message.side}`)
                          : t('admin.disputes.system')}{' '}
                        · {format.dateTime(message.createdAt)}
                      </span>
                      {message.systemCode ? (
                        <span className="text-muted-foreground">
                          {t(`digital.chat.system.${message.systemCode}`)}
                        </span>
                      ) : (
                        <span className="whitespace-pre-wrap break-words">{message.body}</span>
                      )}
                    </li>
                  ))}
                </ol>
              </>
            ) : null}
          </Card>

          <Card className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold">{t('admin.disputes.shipments')}</h2>
            {d.shipments.length === 0 ? (
              <p className="text-muted-foreground">{t('admin.disputes.noShipments')}</p>
            ) : (
              d.shipments.map((s) => (
                <div
                  key={s.kind}
                  className="flex flex-col gap-1 text-sm"
                  data-testid="dispute-shipment"
                >
                  <h3 className="font-semibold">
                    {t(`admin.disputes.shipmentKind.${s.kind}`)} · {s.carrier}
                    {s.trackingNumber ? ` · ${s.trackingNumber}` : ''}
                  </h3>
                  <ol className="flex flex-col gap-0.5 text-muted-foreground">
                    {s.events.map((e) => (
                      <li key={`${e.status}${e.occurredAt}`}>
                        {format.dateTime(e.occurredAt)} ·{' '}
                        {t(`web.orders.shipment.${e.status}` as 'web.orders.shipment.IN_TRANSIT')}
                        {e.location ? ` · ${e.location}` : ''}
                      </li>
                    ))}
                  </ol>
                </div>
              ))
            )}
          </Card>
        </div>

        <div className="flex flex-col gap-6">
          <Card className="flex flex-col gap-2 text-sm">
            <dl className="grid gap-2">
              <dt className="text-muted-foreground">{t('admin.disputes.orderStatus')}</dt>
              <dd>{t(`web.orders.status.${d.order.status}` as 'web.orders.status.PAID')}</dd>
              <dt className="text-muted-foreground">{t('admin.disputes.amounts.total')}</dt>
              <dd>{format.money(d.order.amounts.buyerTotal)}</dd>
              <dt className="text-muted-foreground">{t('admin.disputes.amounts.item')}</dt>
              <dd>{format.money(d.order.amounts.item)}</dd>
              <dt className="text-muted-foreground">{t('admin.disputes.amounts.shipping')}</dt>
              <dd>{format.money(d.order.amounts.shipping)}</dd>
              <dt className="text-muted-foreground">{t('admin.disputes.amounts.fees')}</dt>
              <dd>
                {format.money(d.order.amounts.sellerCommission)} +{' '}
                {format.money(d.order.amounts.buyerServiceFee)}
              </dd>
              <dt className="text-muted-foreground">{t('admin.disputes.owner')}</dt>
              <dd data-testid="dispute-owner">
                {d.arbiter.mine
                  ? t('admin.disputes.ownerMe')
                  : d.arbiter.claimed
                    ? t('admin.disputes.ownerOther')
                    : t('admin.disputes.ownerNone')}
              </dd>
            </dl>
          </Card>

          {d.actions.length > 0 ? (
            <Card className={cn('flex flex-col gap-4')}>
              <h2 className="text-lg font-semibold">{t('admin.disputes.decision')}</h2>
              {d.actions.includes('claim') ? (
                <ActionButton
                  action={claimDisputeAction.bind(null, segment, d.id)}
                  label={t('admin.disputes.claim')}
                  hint={t('admin.disputes.claimHint')}
                  testId="dispute-claim"
                />
              ) : null}
              {d.actions.includes('decide') ? (
                <DecisionForm
                  market={segment}
                  orderId={d.id}
                  canSendBack={d.limits.canSendBack}
                  limits={limits}
                  final={d.appealed}
                />
              ) : null}
              {d.actions.includes('release') ? (
                <ActionButton
                  action={releaseDisputeAction.bind(null, segment, d.id)}
                  label={t('admin.disputes.release')}
                  hint={t('admin.disputes.releaseHint')}
                  variant="outline"
                  testId="dispute-release"
                />
              ) : null}
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
