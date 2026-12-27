import { Alert, Button, Card, Input } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { DailyChart } from '../../../../components/finance/daily-chart';
import { NoAccess } from '../../../../components/shell';
import { Link } from '../../../../i18n/navigation';
import { FINANCE_SERIES, rateOf, type DailyRow } from '../../../../lib/finance';
import { marketSegment } from '../../../../lib/staff';
import { loadOverview } from '../../../../server/finance';
import { formatters } from '../../../../server/format';
import { staffAccess } from '../../../../server/guard';

/**
 * Finans panosu (FINANCE, ADR-0053): defterden hesaplanan dönem toplamları ve günlük seriler,
 * anlık bakiyeler, iade oranı ve bekleyen işler. Günler marketin saat dilimindedir.
 */
export default async function FinancePage({
  params,
  searchParams,
}: PageProps<'/[locale]/[market]/finance'>) {
  const { market: segment } = await params;
  const access = await staffAccess(segment, 'FINANCE');
  if (!access.ok) return <NoAccess />;
  const query = await searchParams;
  const t = await getTranslations();
  const format = await formatters(access.market);
  const result = await loadOverview(access.market, query);
  const base = `/${marketSegment(access.market)}`;

  if (!result.ok) {
    return <Alert tone="danger">{result.error.message}</Alert>;
  }
  const data = result.data;
  const amount = (series: (typeof FINANCE_SERIES)[number], row: DailyRow) =>
    format.money({ amountMinor: row[series], currency: data.currency }) ?? '';
  const chartLabel = (series: (typeof FINANCE_SERIES)[number]) => (row: DailyRow) =>
    t('admin.finance.chartBar', { day: format.day(row.day), amount: amount(series, row) });
  const dayLabel = (row: DailyRow) => format.day(row.day);
  const byAmount = rateOf(data.refundRate.byAmount);
  const byOrders = rateOf(data.refundRate.byOrders);
  const alerts = [
    {
      key: 'withdrawalsInReview',
      count: data.alerts.withdrawalsInReview,
      href: `${base}/withdrawals?status=REVIEW`,
    },
    {
      key: 'failedPayouts',
      count: data.alerts.failedPayouts,
      href: `${base}/withdrawals?status=FAILED`,
    },
    {
      key: 'failedCommands',
      count: data.alerts.failedCommands,
      href: `${base}/payment-commands`,
    },
    {
      key: 'openReconciliationIssues',
      count: data.alerts.openReconciliationIssues,
      href: `${base}/reconciliation`,
    },
  ] as const;
  const snapshot = ['escrow', 'sellerAvailable', 'payoutsInProgress'] as const;
  const charts = (['collections', 'commission'] as const).map((series) => ({
    series,
    title: t('admin.finance.chart', { series: t(`admin.finance.series.${series}`) }),
    label: chartLabel(series),
  }));

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">{t('admin.finance.title')}</h1>
        <p className="text-muted-foreground">{t('admin.finance.body')}</p>
      </div>

      <Card className="flex flex-col gap-3">
        <form method="get" className="flex flex-wrap items-end gap-3" data-testid="finance-range">
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            {t('admin.finance.from')}
            <Input type="date" name="from" defaultValue={data.range.from} className="w-40" />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            {t('admin.finance.to')}
            <Input type="date" name="to" defaultValue={data.range.to} className="w-40" />
          </label>
          <Button type="submit" variant="outline">
            {t('admin.finance.apply')}
          </Button>
        </form>
        <p className="text-xs text-muted-foreground">{t('admin.finance.rangeHint')}</p>
      </Card>

      <section className="flex flex-col gap-3" aria-labelledby="finance-alerts">
        <h2 id="finance-alerts" className="text-lg font-semibold">
          {t('admin.finance.alerts.title')}
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {alerts.map((alert) => (
            <li key={alert.key}>
              <Link href={alert.href} className="block h-full" data-testid={`alert-${alert.key}`}>
                <Card className="flex h-full flex-col gap-1 p-4 hover:bg-muted">
                  <span className="text-2xl font-bold tabular-nums">{alert.count}</span>
                  <span className="text-sm text-muted-foreground">
                    {t(`admin.finance.alerts.${alert.key}`)}
                  </span>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="finance-snapshot">
        <h2 id="finance-snapshot" className="text-lg font-semibold">
          {t('admin.finance.snapshot.title')}
        </h2>
        <ul className="grid grid-cols-[repeat(auto-fit,minmax(13rem,1fr))] gap-3">
          {snapshot.map((key) => (
            <li key={key}>
              <Card className="flex h-full flex-col gap-1 p-4" data-testid={`snapshot-${key}`}>
                <span className="text-sm text-muted-foreground">
                  {t(`admin.finance.snapshot.${key}`)}
                </span>
                <span className="text-xl font-bold tabular-nums [overflow-wrap:anywhere]">
                  {format.money(data.snapshot[key])}
                </span>
              </Card>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="finance-totals">
        <h2 id="finance-totals" className="text-lg font-semibold">
          {t('admin.finance.totals.title', {
            from: format.day(data.range.from),
            to: format.day(data.range.to),
          })}
        </h2>
        <ul
          className="grid grid-cols-[repeat(auto-fit,minmax(13rem,1fr))] gap-3"
          data-testid="finance-totals"
        >
          {FINANCE_SERIES.map((key) => (
            <li key={key}>
              <Card className="flex h-full flex-col gap-1 p-4" data-testid={`total-${key}`}>
                <span className="text-sm text-muted-foreground">
                  {t(`admin.finance.series.${key}`)}
                </span>
                <span className="text-lg font-bold tabular-nums [overflow-wrap:anywhere]">
                  {format.money(data.totals[key])}
                </span>
              </Card>
            </li>
          ))}
          <li>
            <Card className="flex h-full flex-col gap-1 p-4" data-testid="refund-rate">
              <span className="text-sm text-muted-foreground">
                {t('admin.finance.refundRate.title')}
              </span>
              <span className="text-lg font-bold tabular-nums [overflow-wrap:anywhere]">
                {byAmount === null
                  ? t('admin.finance.refundRate.none')
                  : t('admin.finance.percent', { rate: byAmount })}
              </span>
              <span className="text-xs text-muted-foreground">
                {byOrders === null
                  ? t('admin.finance.refundRate.noOrders')
                  : t('admin.finance.refundRate.orders', {
                      rate: byOrders,
                      refunded: data.refundRate.refundedOrders,
                      settled: data.refundRate.settledOrders,
                    })}
              </span>
            </Card>
          </li>
        </ul>
      </section>

      <Card className="grid gap-6 p-4 md:grid-cols-2">
        {charts.map((chart) => (
          <DailyChart
            key={chart.series}
            title={chart.title}
            rows={data.daily}
            series={chart.series}
            label={chart.label}
            day={dayLabel}
            emptyLabel={t('admin.finance.chartEmpty')}
          />
        ))}
      </Card>

      <details className="rounded-lg border border-border p-4">
        <summary className="cursor-pointer text-sm font-semibold">
          {t('admin.finance.table')}
        </summary>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm" data-testid="finance-daily">
            <thead>
              <tr className="text-left text-muted-foreground">
                <th scope="col" className="py-1 pr-4 font-medium">
                  {t('admin.finance.day')}
                </th>
                {FINANCE_SERIES.map((key) => (
                  <th key={key} scope="col" className="py-1 pr-4 text-right font-medium">
                    {t(`admin.finance.series.${key}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.daily.map((row) => (
                <tr key={row.day} className="border-t border-border">
                  <th scope="row" className="py-1 pr-4 text-left font-normal">
                    {dayLabel(row)}
                  </th>
                  {FINANCE_SERIES.map((key) => (
                    <td key={key} className="py-1 pr-4 text-right tabular-nums">
                      {amount(key, row)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
