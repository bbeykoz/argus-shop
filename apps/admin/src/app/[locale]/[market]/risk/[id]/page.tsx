import { Alert, Badge, Card } from '@argus/ui';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { RiskReviewForm } from '../../../../../components/risk/review-form';
import { NoAccess } from '../../../../../components/shell';
import { Link } from '../../../../../i18n/navigation';
import { isRiskOrderOf, type RiskParty } from '../../../../../lib/risk';
import { marketSegment } from '../../../../../lib/staff';
import { formatters } from '../../../../../server/format';
import { staffAccess } from '../../../../../server/guard';
import { loadRiskOrder } from '../../../../../server/risk';

/**
 * Risk incelemesi (RISK, ADR-0047): skoru oluşturan sinyaller, tarafların hesap yaşı, doğrulama
 * seviyesi ve geçmişi (kişisel veri yok), tutarlar ve kazanç durumu; onay veya ret.
 */
export default async function RiskOrderPage({ params }: PageProps<'/[locale]/[market]/risk/[id]'>) {
  const { market: segment, id } = await params;
  const access = await staffAccess(segment, 'RISK');
  if (!access.ok) return <NoAccess />;
  if (!isRiskOrderOf(id, access.market)) notFound();
  const t = await getTranslations();
  const format = await formatters(access.market);
  const result = await loadRiskOrder(access.market, id);
  if (!result.ok) {
    if (result.error.status === 404) notFound();
    return <Alert tone="danger">{result.error.message}</Alert>;
  }
  const d = result.data;
  const base = `/${marketSegment(access.market)}/risk`;

  const party = (title: string, p: RiskParty) => (
    <div className="flex flex-col gap-1 text-sm">
      <h3 className="font-semibold">{title}</h3>
      <p>{t('admin.risk.party.age', { days: p.accountAgeDays ?? 0 })}</p>
      <p>{t('admin.risk.party.kyc', { level: p.kycLevel ?? 0 })}</p>
      <p>
        {t('admin.risk.party.history', {
          completed: p.completedOrders,
          refunded: p.refundedOrders,
        })}
      </p>
    </div>
  );

  return (
    <div className="flex flex-col gap-6" data-testid="risk-detail">
      <div className="flex flex-col gap-1">
        <Link href={base} className="text-sm text-primary hover:underline">
          {t('admin.risk.back')}
        </Link>
        <h1 className="text-2xl font-bold">{d.listingTitle}</h1>
        <div className="flex flex-wrap gap-2">
          <Badge tone="accent">
            {t('admin.risk.scoreOf', { score: d.score ?? 0, threshold: d.reviewScore })}
          </Badge>
          <Badge tone="neutral">
            {t(`admin.risk.orderStatus.${d.status}` as 'admin.risk.orderStatus.PAID')}
          </Badge>
          {d.overdue ? <Badge tone="primary">{t('admin.risk.overdue')}</Badge> : null}
        </div>
        <p className="text-sm text-muted-foreground">{t('admin.risk.auditNotice')}</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="flex flex-col gap-6">
          <Card className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold">{t('admin.risk.signals')}</h2>
            {d.signals.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('admin.risk.noSignals')}</p>
            ) : (
              <ul className="flex flex-col gap-2 text-sm" data-testid="risk-signals">
                {d.signals.map((signal) => (
                  <li key={signal.code} className="flex items-center justify-between gap-3">
                    <span>
                      {t(`risk.signals.${signal.code}` as 'risk.signals.SAME_PARTY')}
                      {signal.value === undefined ? null : (
                        <span className="text-muted-foreground"> ({signal.value})</span>
                      )}
                    </span>
                    <Badge tone="neutral">+{signal.weight}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card className="grid gap-4 sm:grid-cols-2">
            {party(t('admin.risk.buyer'), d.buyer)}
            {party(t('admin.risk.seller'), d.seller)}
          </Card>
        </div>
        <div className="flex flex-col gap-6">
          <Card className="flex flex-col gap-2 text-sm">
            <h2 className="text-lg font-semibold">{t('admin.risk.order')}</h2>
            <p>
              {t('admin.risk.amounts.total', {
                amount: format.money(d.order.amounts.buyerTotal) ?? '',
              })}
            </p>
            <p>
              {t('admin.risk.amounts.sellerNet', {
                amount: format.money(d.order.amounts.sellerNet) ?? '',
              })}
            </p>
            {d.heldAt ? <p>{t('admin.risk.heldAt', { at: format.dateTime(d.heldAt) })}</p> : null}
            {d.payoutWaiting ? <p>{t('admin.risk.payoutWaitingHint')}</p> : null}
            {d.disputeOpen ? <p>{t('admin.risk.disputeOpenHint')}</p> : null}
          </Card>
          <Card className="flex flex-col gap-4">
            <h2 className="text-lg font-semibold">{t('admin.risk.decision')}</h2>
            {d.review ? (
              <div className="flex flex-col gap-1 text-sm" data-testid="risk-review">
                <p className="font-semibold">{t(`admin.risk.outcome.${d.review.outcome}`)}</p>
                <p>{t('admin.risk.reviewedAt', { at: format.dateTime(d.review.at) })}</p>
                {d.review.note ? (
                  <p className="whitespace-pre-wrap break-words">{d.review.note}</p>
                ) : null}
              </div>
            ) : null}
            {d.actions.includes('approve') ? (
              <RiskReviewForm market={segment} orderId={d.id} outcome="approve" />
            ) : null}
            {d.actions.includes('reject') ? (
              <RiskReviewForm market={segment} orderId={d.id} outcome="reject" />
            ) : null}
          </Card>
        </div>
      </div>
    </div>
  );
}
