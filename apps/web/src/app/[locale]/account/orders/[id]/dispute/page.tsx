import { formatMoney } from '@argus/i18n';
import { Alert, Badge, Card } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import {
  AcceptForm,
  ConfirmAction,
  OpenDisputeForm,
  ShipReturnForm,
  StatementForm,
} from '../../../../../../components/disputes/dispute-forms';
import { PhishingNotice } from '../../../../../../components/phishing-notice';
import { Link } from '../../../../../../i18n/navigation';
import {
  disputeDeadline,
  disputeReasons,
  disputeTimeline,
  disputeTone,
  type DisputeEvidence,
  type DisputeShipment,
  type DisputeView,
} from '../../../../../../lib/disputes';
import { pageContext } from '../../../../../../server/context';
import { loadPlaces } from '../../../../../../server/listings';
import { loadDispute, loadOrder, loadPlaceChain } from '../../../../../../server/orders';
import { requireUser } from '../../../../../../server/require-user';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.disputes');
  return { title: t('title'), robots: { index: false } };
}

/**
 * Uyuşmazlık ekranı (Faz 7g): alıcı kanıtla sorun bildirir; satıcı kabul eder veya kanıtla itiraz
 * eder; iade kargosu, satıcının kontrolü, hakem kararı ve itiraz. Para hareketi kararla
 * otomatik (ADR-0044/0045/0046); bu sayfa yalnızca durumu ve sıradaki işlemi gösterir.
 */
export default async function DisputePage({
  params,
}: PageProps<'/[locale]/account/orders/[id]/dispute'>) {
  const { id } = await params;
  await requireUser({ pathname: '/account/orders/[id]/dispute', params: { id } });
  const order = await loadOrder(id);
  if (!order) notFound();
  const t = await getTranslations('web.disputes');
  const tr = await getTranslations('dispute.reasons');
  const { locale, config, dateTime } = await pageContext();
  const dispute = order.dispute ? await loadDispute(order.id) : null;
  const canOpen = !dispute && order.actions.includes('issueReported');
  if (!dispute && !canOpen) notFound();
  const limits = config.disputes.evidence;
  const back = (
    <Link
      href={{ pathname: '/account/orders/[id]', params: { id: order.id } }}
      className="text-sm text-primary underline-offset-4 hover:underline"
    >
      {t('back')}
    </Link>
  );

  if (!dispute) {
    return (
      <div className="flex flex-col gap-4" data-testid="dispute-page">
        {back}
        <h1 className="text-xl font-bold">{t('open.heading', { title: order.listing.title })}</h1>
        <OpenDisputeForm
          orderId={order.id}
          reasons={disputeReasons(order.fulfillment, order.status)}
          limits={limits}
        />
      </div>
    );
  }

  const role = order.role;
  const can = (action: DisputeView['actions'][number]) => dispute.actions.includes(action);
  const deadline = disputeDeadline(dispute);
  const money = (m: Parameters<typeof formatMoney>[0]) => formatMoney(m, locale);
  const [regions, returnPlaces] = await Promise.all([
    can('accept') && dispute.needsReturn ? loadPlaces() : [],
    loadPlaceChain(dispute.returnAddress?.placeId),
  ]);
  const party = (p: DisputeEvidence['party']) => t(`party.${p}`);
  const buyerEvidence = dispute.evidence.filter((e) => e.party === 'BUYER');
  const sellerEvidence = dispute.evidence.filter((e) => e.party !== 'BUYER');

  return (
    <div className="flex flex-col gap-4" data-testid="dispute-page">
      <PhishingNotice />
      {back}
      <Card className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-col">
            <span className="text-xs text-muted-foreground">
              {t('title')} · {tr(dispute.reason)}
            </span>
            <h1 className="text-xl font-bold">{order.listing.title}</h1>
          </div>
          <Badge tone={disputeTone(dispute, role)} data-testid="dispute-status">
            {dispute.status === 'RESOLVED' && dispute.outcome
              ? t(`outcome.${dispute.outcome}`)
              : t(`status.${dispute.status}`)}
          </Badge>
        </div>
        <p className="text-sm" data-testid="dispute-explain">
          {dispute.status === 'RESOLVED' && dispute.outcome
            ? t(`resolved.${dispute.outcome}.${role}`)
            : t(`explain.${dispute.status}.${role}`)}
        </p>
        {deadline ? (
          <p className="text-sm font-medium" data-testid="dispute-deadline">
            {t(`deadline.${deadline.key}.${role}`, { date: dateTime(deadline.at) })}
          </p>
        ) : null}
        {dispute.escalation && dispute.status === 'IN_ARBITRATION' ? (
          <Alert tone="info">{t(`escalation.${dispute.escalation}`)}</Alert>
        ) : null}
      </Card>

      {dispute.decision ? (
        <Card className="flex flex-col gap-2" data-testid="dispute-decision">
          <h2 className="font-semibold">{t('decision.title')}</h2>
          <p className="text-sm font-medium">
            {t(`outcome.${dispute.decision.outcome}`)}
            {dispute.decision.refund
              ? ` · ${t('decision.refund', { amount: money(dispute.decision.refund) })}`
              : null}
          </p>
          {dispute.decision.reason ? (
            <p className="whitespace-pre-line text-sm" data-testid="dispute-decision-reason">
              {dispute.decision.reason}
            </p>
          ) : null}
          {dispute.decision.sendBack ? (
            <p className="text-sm text-muted-foreground">{t(`decision.sendBack.${role}`)}</p>
          ) : null}
          <p className="text-xs text-muted-foreground">
            {t('decision.decidedAt', { date: dateTime(dispute.decision.decidedAt) })}
            {dispute.decision.final ? ` · ${t('decision.final')}` : null}
          </p>
        </Card>
      ) : null}

      {dispute.appeal ? (
        <Card className="flex flex-col gap-2" data-testid="dispute-appeal">
          <h2 className="font-semibold">
            {t('appeal.made', { party: dispute.appeal.by ? party(dispute.appeal.by) : '' })}
          </h2>
          {dispute.appeal.statement ? (
            <p className="whitespace-pre-line text-sm">{dispute.appeal.statement}</p>
          ) : null}
        </Card>
      ) : null}

      <DisputeActions
        dispute={dispute}
        orderId={order.id}
        limits={limits}
        regions={regions}
        carriers={config.shipping.carriers}
        postalCode={config.shipping.postalCode}
      />

      {dispute.returnShipment ? (
        <ShipmentCard
          title={t('shipment.return')}
          shipment={dispute.returnShipment}
          testId="dispute-return-shipment"
        />
      ) : null}
      {dispute.redelivery ? (
        <ShipmentCard
          title={t('shipment.redelivery')}
          shipment={dispute.redelivery}
          testId="dispute-redelivery"
        />
      ) : null}
      {dispute.returnAddress ? (
        <Card className="flex flex-col gap-1 text-sm" data-testid="dispute-return-address">
          <h2 className="font-semibold">{t('shipment.returnAddress')}</h2>
          <span>{dispute.returnAddress.fullName}</span>
          <span>{dispute.returnAddress.line}</span>
          <span>
            {[dispute.returnAddress.neighborhood, ...returnPlaces.map((p) => p.name)]
              .filter(Boolean)
              .join(', ')}
            {dispute.returnAddress.postalCode ? ` ${dispute.returnAddress.postalCode}` : ''}
          </span>
        </Card>
      ) : null}

      {dispute.refund || dispute.returnShipping || dispute.outboundShipping ? (
        <Card className="flex flex-col gap-2">
          <h2 className="font-semibold">{t('amounts.title')}</h2>
          <dl
            className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm"
            data-testid="dispute-amounts"
          >
            {dispute.refund ? (
              <>
                <dt>{t('amounts.refund')}</dt>
                <dd className="text-right font-semibold">{money(dispute.refund)}</dd>
              </>
            ) : null}
            {dispute.returnShipping ? (
              <>
                <dt>{t('amounts.returnShipping')}</dt>
                <dd className="text-right">{money(dispute.returnShipping)}</dd>
              </>
            ) : null}
            {dispute.outboundShipping ? (
              <>
                <dt>{t('amounts.outboundShipping')}</dt>
                <dd className="text-right">{money(dispute.outboundShipping)}</dd>
              </>
            ) : null}
          </dl>
        </Card>
      ) : null}

      <Card className="flex flex-col gap-3">
        <h2 className="font-semibold">{t('statements.title')}</h2>
        <Statement label={t('statements.buyer')} text={dispute.description} />
        <EvidenceList
          items={buyerEvidence}
          party={party}
          dateTime={dateTime}
          empty={t('noEvidence')}
        />
        {dispute.sellerStatement ? (
          <Statement label={t('statements.seller')} text={dispute.sellerStatement} />
        ) : null}
        {sellerEvidence.length > 0 ? (
          <EvidenceList items={sellerEvidence} party={party} dateTime={dateTime} empty="" />
        ) : null}
      </Card>

      <Card className="flex flex-col gap-2">
        <h2 className="font-semibold">{t('history')}</h2>
        <ol className="flex flex-col gap-1 text-sm" data-testid="dispute-timeline">
          {disputeTimeline(dispute).map((entry) => (
            <li key={entry.event} className="flex justify-between gap-2">
              <span>{t(`timeline.${entry.event}`)}</span>
              <span className="text-muted-foreground">{dateTime(entry.at)}</span>
            </li>
          ))}
        </ol>
      </Card>
    </div>
  );
}

/** Rolün o anki işlemleri (API `actions` listesine göre). */
function DisputeActions({
  dispute,
  orderId,
  limits,
  regions,
  carriers,
  postalCode,
}: {
  readonly dispute: DisputeView;
  readonly orderId: string;
  readonly limits: Parameters<typeof StatementForm>[0]['limits'];
  readonly regions: Parameters<typeof AcceptForm>[0]['regions'];
  readonly carriers: Parameters<typeof ShipReturnForm>[0]['carriers'];
  readonly postalCode: Parameters<typeof AcceptForm>[0]['postalCode'];
}) {
  if (dispute.actions.length === 0) return null;
  const can: Partial<Record<DisputeView['actions'][number], true>> = Object.fromEntries(
    dispute.actions.map((action) => [action, true]),
  );
  return (
    <div className="flex flex-col gap-2" data-testid="dispute-actions">
      {can.accept ? (
        <AcceptForm
          orderId={orderId}
          needsReturn={dispute.needsReturn}
          regions={regions}
          postalCode={postalCode}
        />
      ) : null}
      {can.contest ? <StatementForm orderId={orderId} kind="contest" limits={limits} /> : null}
      {can.shipReturn ? <ShipReturnForm orderId={orderId} carriers={carriers} /> : null}
      {can.returnReceived ? <ConfirmAction orderId={orderId} kind="returnReceived" /> : null}
      {can.returnRejected ? (
        <StatementForm orderId={orderId} kind="rejectReturn" limits={limits} />
      ) : null}
      {can.appeal ? <StatementForm orderId={orderId} kind="appeal" limits={limits} /> : null}
      {can.withdraw ? <ConfirmAction orderId={orderId} kind="withdraw" /> : null}
    </div>
  );
}

async function ShipmentCard({
  title,
  shipment,
  testId,
}: {
  readonly title: string;
  readonly shipment: DisputeShipment;
  readonly testId: string;
}) {
  const t = await getTranslations('web.orders');
  return (
    <Card className="flex flex-col gap-1 text-sm" data-testid={testId}>
      <h2 className="font-semibold">{title}</h2>
      <span>
        {t(`carriers.${shipment.carrier}`)} · {t(`shipment.${shipment.status}`)}
      </span>
      {shipment.shipmentCode ? (
        <span>
          {t('detail.shipmentCode')}: <strong>{shipment.shipmentCode}</strong>
        </span>
      ) : null}
      {shipment.trackingNumber ? (
        <span>
          {t('detail.trackingNumber')}: {shipment.trackingNumber}
        </span>
      ) : null}
      {shipment.labelUrl ? (
        <a
          href={shipment.labelUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary underline-offset-4 hover:underline"
        >
          {t('detail.label')}
        </a>
      ) : null}
    </Card>
  );
}

function Statement({ label, text }: { readonly label: string; readonly text: string }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <p className="whitespace-pre-line text-sm">{text}</p>
    </div>
  );
}

function EvidenceList({
  items,
  party,
  dateTime,
  empty,
}: {
  readonly items: readonly DisputeEvidence[];
  readonly party: (p: DisputeEvidence['party']) => string;
  readonly dateTime: (value: string) => string;
  readonly empty: string;
}) {
  if (items.length === 0) {
    return empty ? <p className="text-sm text-muted-foreground">{empty}</p> : null;
  }
  return (
    <ul className="grid gap-3 sm:grid-cols-2" data-testid="dispute-evidence">
      {items.map((e) => (
        <li key={e.url} className="flex flex-col gap-1 text-sm">
          <span className="text-xs text-muted-foreground">
            {party(e.party)} · {dateTime(e.createdAt)}
          </span>
          {e.kind === 'IMAGE' ? (
            <a href={e.url} target="_blank" rel="noopener noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element -- kısa süreli imzalı adres */}
              <img
                src={e.url}
                alt=""
                loading="lazy"
                decoding="async"
                className="max-h-56 rounded-md"
              />
            </a>
          ) : (
            <video src={e.url} controls preload="metadata" className="max-h-56 rounded-md" />
          )}
        </li>
      ))}
    </ul>
  );
}
