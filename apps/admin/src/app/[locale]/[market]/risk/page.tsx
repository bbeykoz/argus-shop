import { Alert, Badge, Card, cn } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { NoAccess } from '../../../../components/shell';
import { Link } from '../../../../i18n/navigation';
import { RISK_VIEWS, riskView } from '../../../../lib/risk';
import { marketSegment } from '../../../../lib/staff';
import { formatters } from '../../../../server/format';
import { staffAccess } from '../../../../server/guard';
import { loadRiskQueue } from '../../../../server/risk';

/**
 * Risk kuyruğu (RISK, ADR-0047): "Bekleyenler" skoru eşiği aşan, incelenmemiş siparişler (en eski
 * önce; süreyi aşanlar işaretli), "İncelenenler" son kararlar.
 */
export default async function RiskQueuePage({
  params,
  searchParams,
}: PageProps<'/[locale]/[market]/risk'>) {
  const { market: segment } = await params;
  const access = await staffAccess(segment, 'RISK');
  if (!access.ok) return <NoAccess />;
  const view = riskView((await searchParams).view);
  const t = await getTranslations();
  const format = await formatters(access.market);
  const result = await loadRiskQueue(access.market, view);
  const base = `/${marketSegment(access.market)}/risk`;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">{t('admin.risk.title')}</h1>
        <p className="text-muted-foreground">{t('admin.risk.body')}</p>
      </div>
      <nav className="flex gap-1" aria-label={t('admin.risk.views.label')}>
        {RISK_VIEWS.map((item) => (
          <Link
            key={item}
            href={`${base}?view=${item}`}
            aria-current={item === view ? 'page' : undefined}
            className={cn(
              'rounded-md px-3 py-1.5 text-sm font-medium',
              item === view ? 'bg-primary text-primary-foreground' : 'hover:bg-muted',
            )}
          >
            {t(`admin.risk.views.${item}`)}
          </Link>
        ))}
      </nav>
      {!result.ok ? (
        <Alert tone="danger">{result.error.message}</Alert>
      ) : result.data.items.length === 0 ? (
        <Card>
          <p className="text-muted-foreground">{t(`admin.risk.empty.${view}`)}</p>
        </Card>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="risk-queue">
          {result.data.items.map((item) => (
            <li key={item.id}>
              <Card className="flex flex-col gap-2 p-4" data-testid="risk-item">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="accent">{t('admin.risk.score', { score: item.score ?? 0 })}</Badge>
                  {item.overdue ? <Badge tone="primary">{t('admin.risk.overdue')}</Badge> : null}
                  {item.payoutWaiting ? (
                    <Badge tone="neutral">{t('admin.risk.payoutWaiting')}</Badge>
                  ) : null}
                  {item.disputeOpen ? (
                    <Badge tone="neutral">{t('admin.risk.disputeOpen')}</Badge>
                  ) : null}
                  {item.review ? (
                    <Badge tone="neutral">{t(`admin.risk.outcome.${item.review.outcome}`)}</Badge>
                  ) : null}
                  <Link
                    href={`${base}/${item.id}`}
                    className="truncate font-semibold text-primary hover:underline"
                  >
                    {item.listingTitle}
                  </Link>
                </div>
                <p className="text-sm text-muted-foreground">
                  {[
                    format.money(item.total),
                    t(`admin.risk.orderStatus.${item.status}` as 'admin.risk.orderStatus.PAID'),
                    item.review
                      ? t('admin.risk.reviewedAt', { at: format.dateTime(item.review.at) })
                      : item.heldAt
                        ? t('admin.risk.heldAt', { at: format.dateTime(item.heldAt) })
                        : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
