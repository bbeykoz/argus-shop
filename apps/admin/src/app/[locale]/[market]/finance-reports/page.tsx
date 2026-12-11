import { getMarketConfig } from '@argus/config';
import { Alert, Badge, Card } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { ActionButton } from '../../../../components/action-button';
import { AutoRefresh } from '../../../../components/finance/auto-refresh';
import { ReportForm } from '../../../../components/finance/report-form';
import { Pager } from '../../../../components/finance/view-nav';
import { NoAccess } from '../../../../components/shell';
import { hasPending, type ReportStatus } from '../../../../lib/finance-reports';
import { marketSegment } from '../../../../lib/staff';
import { pageOf } from '../../../../lib/users';
import { downloadReportAction } from '../../../../server/actions/finance-reports';
import { loadReports } from '../../../../server/finance-reports';
import { formatters } from '../../../../server/format';
import { staffAccess } from '../../../../server/guard';

const TONES: Record<ReportStatus, 'trust' | 'accent' | 'neutral'> = {
  DONE: 'trust',
  FAILED: 'accent',
  PENDING: 'neutral',
  EXPIRED: 'neutral',
};

/**
 * Finans raporları (FINANCE, ADR-0054): dönemsel komisyon, ödeme kuruluşu raporu ve DAC7
 * (yalnızca AB). İstek arka planda hazırlanır; indirme kısa ömürlü bağlantıyla ve denetlenir.
 */
export default async function FinanceReportsPage({
  params,
  searchParams,
}: PageProps<'/[locale]/[market]/finance-reports'>) {
  const { market: segment } = await params;
  const access = await staffAccess(segment, 'FINANCE');
  if (!access.ok) return <NoAccess />;
  const query = await searchParams;
  const page = pageOf(query.page);
  const t = await getTranslations();
  const format = await formatters(access.market);
  const result = await loadReports(access.market, page);
  const market = marketSegment(access.market);
  const config = getMarketConfig(access.market);
  const currentYear = Number(
    new Intl.DateTimeFormat('en-CA', { timeZone: config.timeZone, year: 'numeric' }).format(
      new Date(),
    ),
  );
  const pageHref = (target: number) => `/${market}/finance-reports?page=${target}`;
  const pending = result.ok && hasPending(result.data.items);

  return (
    <div className="flex flex-col gap-6">
      <AutoRefresh active={pending} />
      <div>
        <h1 className="text-2xl font-bold">{t('admin.financeReports.title')}</h1>
        <p className="text-muted-foreground">
          {t('admin.financeReports.body', { days: config.finance.reportRetentionDays })}
        </p>
      </div>
      <Card className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t('admin.financeReports.request.title')}</h2>
        <ReportForm
          market={market}
          kinds={result.ok ? result.data.kinds : []}
          currentYear={currentYear}
        />
      </Card>
      <section className="flex flex-col gap-3" aria-labelledby="report-list">
        <h2 id="report-list" className="text-lg font-semibold">
          {t('admin.financeReports.list.title')}
        </h2>
        {pending ? (
          <p className="text-sm text-muted-foreground" role="status">
            {t('admin.financeReports.list.pending')}
          </p>
        ) : null}
        {!result.ok ? (
          <Alert tone="danger">{result.error.message}</Alert>
        ) : result.data.items.length === 0 ? (
          <Card>
            <p className="text-muted-foreground">{t('admin.financeReports.list.empty')}</p>
          </Card>
        ) : (
          <ul className="flex flex-col gap-3" data-testid="report-list">
            {result.data.items.map((item) => {
              const period =
                item.kind === 'DAC7'
                  ? t('admin.financeReports.list.year', { year: item.from.slice(0, 4) })
                  : t('admin.financeReports.list.period', {
                      from: format.day(item.from),
                      to: format.day(item.to),
                    });
              const facts = [
                period,
                item.rowCount === null
                  ? null
                  : t('admin.financeReports.list.rows', { count: item.rowCount }),
                t('admin.financeReports.list.createdAt', { at: format.dateTime(item.createdAt) }),
                item.expiresAt && item.status === 'DONE'
                  ? t('admin.financeReports.list.expiresAt', {
                      at: format.dateTime(item.expiresAt),
                    })
                  : null,
              ]
                .filter(Boolean)
                .join(' · ');
              return (
                <li key={item.id}>
                  <Card className="flex flex-wrap items-center gap-3 p-4" data-testid="report-item">
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={TONES[item.status]} data-testid="report-status">
                          {t(`admin.financeReports.status.${item.status}`)}
                        </Badge>
                        <span className="font-semibold">
                          {t(`admin.financeReports.kind.${item.kind}`)}
                        </span>
                      </div>
                      <p className="text-sm text-muted-foreground">{facts}</p>
                      {item.error ? (
                        <p className="text-sm text-accent">
                          {t('admin.financeReports.list.error', { error: item.error })}
                        </p>
                      ) : null}
                    </div>
                    {item.status === 'DONE' ? (
                      <ActionButton
                        action={downloadReportAction.bind(null, market, item.id)}
                        label={t('admin.financeReports.list.download')}
                        variant="outline"
                        testId="report-download"
                      />
                    ) : null}
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      {result.ok ? (
        <Pager
          label={t('admin.users.pages')}
          previous={
            page > 0 ? { href: pageHref(page - 1), label: t('admin.users.previous') } : null
          }
          next={
            result.data.hasMore ? { href: pageHref(page + 1), label: t('admin.users.next') } : null
          }
        />
      ) : null}
    </div>
  );
}
