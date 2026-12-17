import { Alert, Button, Card, cn, Input } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { TrendChart, type TrendPoint } from '../../../../components/analytics/trend-chart';
import { NoAccess } from '../../../../components/shell';
import { Link } from '../../../../i18n/navigation';
import {
  ANALYTICS_METRICS,
  analyticsHref,
  type AnalyticsDay,
  type AnalyticsMetric,
  CATEGORY_METRICS,
  changeOf,
  funnelWidths,
  niceMax,
  PRESETS,
  presetRange,
  shareWidths,
} from '../../../../lib/analytics';
import { marketSegment } from '../../../../lib/staff';
import { loadAnalytics } from '../../../../server/analytics';
import { formatters } from '../../../../server/format';
import { staffAccess } from '../../../../server/guard';

const CHANGE_TONE = {
  up: 'text-trust',
  down: 'text-danger',
  flat: 'text-muted-foreground',
} as const;

/**
 * Analitik panosu (FINANCE, ADMIN; ADR-0063): dönem ve kategori süzgeci en üstte ve her şeyi
 * kapsar. Ölçü kartları önceki eşit döneme göre değişimle; günlük aktif kullanıcı ve yeni ilan
 * grafikleri; dönüşüm hunisi; GMV'ye göre sıralı kategori kırılımı; günlük tablo.
 */
export default async function AnalyticsPage({
  params,
  searchParams,
}: PageProps<'/[locale]/[market]/analytics'>) {
  const { market: segment } = await params;
  const access = await staffAccess(segment, 'FINANCE');
  if (!access.ok) return <NoAccess />;
  const query = await searchParams;
  const t = await getTranslations();
  const format = await formatters(access.market);
  const result = await loadAnalytics(access.market, query);
  const base = `/${marketSegment(access.market)}/analytics`;

  const header = (
    <div>
      <h1 className="text-2xl font-bold">{t('admin.analytics.title')}</h1>
      <p className="text-muted-foreground">{t('admin.analytics.body')}</p>
    </div>
  );
  if (!result.ok) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <Alert tone="danger">{result.error.message}</Alert>
      </div>
    );
  }
  const data = result.data;
  if (!data.enabled) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <Card>
          <p className="text-muted-foreground" data-testid="analytics-disabled">
            {t('admin.analytics.disabled')}
          </p>
        </Card>
      </div>
    );
  }

  const categoryId = data.category?.id ?? null;
  const money = (amountMinor: number) =>
    format.money({ amountMinor, currency: data.currency }) ?? '';
  const noData = t('admin.analytics.noData');
  const value = (metric: AnalyticsMetric, totals: typeof data.totals) => {
    const amount = totals[metric];
    if (amount === null) return noData;
    return metric === 'gmvMinor' ? money(amount) : format.number(amount);
  };
  const length = data.daily.length;
  const presetActive = (days: number) =>
    length === days && data.range.to === presetRange(data.range.to, days).to;

  const series = (pick: (row: AnalyticsDay) => number | null): TrendPoint[] =>
    data.daily.map((row) => {
      const amount = pick(row);
      return {
        day: row.day,
        label: format.day(row.day),
        value: amount,
        text: amount === null ? noData : format.number(amount),
      };
    });
  const chart = (pick: (row: AnalyticsDay) => number | null) => {
    const points = series(pick);
    const max = niceMax(Math.max(0, ...points.map((p) => p.value ?? 0)));
    const ticks = [0, max / 2, max]
      .filter((tick) => Number.isInteger(tick))
      .map((tick) => ({ value: tick, label: format.number(tick) }));
    return { points, max, ticks };
  };
  const active = chart((row) => row.activeUsers);
  const listings = chart((row) => row.listings);

  const funnel = [
    { key: 'views', count: data.funnel.views, rate: null },
    {
      key: 'conversations',
      count: data.funnel.conversations,
      rate: data.funnel.viewToConversationBp,
    },
    { key: 'orders', count: data.funnel.orders, rate: data.funnel.conversationToOrderBp },
  ] as const;
  const funnelBars = funnelWidths(funnel.map((stage) => stage.count));
  // Dönemde hiç hareketi olmayan kategoriler listelenmez (ağaçta yüzlerce boş satır olabilir).
  const rows = data.categories.filter((row) => CATEGORY_METRICS.some((metric) => row[metric] > 0));
  const shares = shareWidths(rows.map((c) => c.gmvMinor));

  return (
    <div className="flex flex-col gap-6">
      {header}

      <Card className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end gap-3" data-testid="analytics-filters">
          <nav className="flex gap-1" aria-label={t('admin.analytics.presets.label')}>
            {PRESETS.map((days) => (
              <Link
                key={days}
                href={analyticsHref(base, presetRange(data.range.to, days), categoryId)}
                aria-current={presetActive(days) ? 'true' : undefined}
                className={cn(
                  'rounded-md px-3 py-2 text-sm font-medium',
                  presetActive(days) ? 'bg-primary text-primary-foreground' : 'hover:bg-muted',
                )}
                data-testid={`analytics-preset-${days}`}
              >
                {t('admin.analytics.presets.days', { days })}
              </Link>
            ))}
          </nav>
          <form method="get" className="flex flex-wrap items-end gap-3">
            {categoryId ? <input type="hidden" name="category" value={categoryId} /> : null}
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              {t('admin.analytics.from')}
              <Input type="date" name="from" defaultValue={data.range.from} className="w-40" />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              {t('admin.analytics.to')}
              <Input type="date" name="to" defaultValue={data.range.to} className="w-40" />
            </label>
            <Button type="submit" variant="outline">
              {t('admin.analytics.apply')}
            </Button>
          </form>
        </div>
        <nav aria-label={t('admin.analytics.categoryPath')} data-testid="analytics-path">
          <ol className="flex flex-wrap items-center gap-1 text-sm">
            <li>
              {categoryId ? (
                <Link
                  href={analyticsHref(base, data.range, null)}
                  className="text-primary hover:underline"
                >
                  {t('admin.analytics.allCategories')}
                </Link>
              ) : (
                <span className="font-semibold" aria-current="page">
                  {t('admin.analytics.allCategories')}
                </span>
              )}
            </li>
            {data.path.map((node) => (
              <li
                key={node.id}
                className="flex items-center gap-1 before:text-muted-foreground before:content-['/']"
              >
                {node.id === categoryId ? (
                  <span className="font-semibold" aria-current="page">
                    {node.name}
                  </span>
                ) : (
                  <Link
                    href={analyticsHref(base, data.range, node.id)}
                    className="text-primary hover:underline"
                  >
                    {node.name}
                  </Link>
                )}
              </li>
            ))}
          </ol>
        </nav>
        <p className="text-xs text-muted-foreground">
          {t('admin.analytics.rangeHint', {
            from: format.day(data.previous.from),
            to: format.day(data.previous.to),
          })}
          {categoryId ? ` ${t('admin.analytics.scopeNote')}` : ''}
        </p>
      </Card>

      <section className="flex flex-col gap-3" aria-labelledby="analytics-totals">
        <h2 id="analytics-totals" className="text-lg font-semibold">
          {t('admin.analytics.totals', {
            from: format.day(data.range.from),
            to: format.day(data.range.to),
          })}
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {ANALYTICS_METRICS.map((metric) => {
            const change = changeOf(data.change[metric]);
            return (
              <li key={metric}>
                <Card className="flex h-full flex-col gap-1 p-4" data-testid={`kpi-${metric}`}>
                  <span className="text-sm text-muted-foreground">
                    {t(`admin.analytics.metrics.${metric}`)}
                  </span>
                  <span className="text-2xl font-semibold" data-testid={`kpi-${metric}-value`}>
                    {value(metric, data.totals)}
                  </span>
                  <span
                    className={cn(
                      'text-xs',
                      change ? CHANGE_TONE[change.direction] : 'text-muted-foreground',
                    )}
                  >
                    {change
                      ? t(`admin.analytics.change.${change.direction}`, { rate: change.rate })
                      : t('admin.analytics.change.none')}
                  </span>
                  {metric === 'activeUsersAvg' && data.totals.activeUsersPeak !== null ? (
                    <span className="text-xs text-muted-foreground">
                      {t('admin.analytics.peak', {
                        count: format.number(data.totals.activeUsersPeak),
                      })}
                    </span>
                  ) : null}
                </Card>
              </li>
            );
          })}
          <li>
            <Card className="flex h-full flex-col gap-1 p-4" data-testid="kpi-monthlyUsers">
              <span className="text-sm text-muted-foreground">
                {t('admin.analytics.metrics.monthlyUsers')}
              </span>
              <span className="text-2xl font-semibold" data-testid="kpi-monthlyUsers-value">
                {data.monthlyUsers === null ? noData : format.number(data.monthlyUsers)}
              </span>
              <span className="text-xs text-muted-foreground">
                {t('admin.analytics.monthlyHint', { day: format.day(data.range.to) })}
              </span>
            </Card>
          </li>
        </ul>
      </section>

      <Card className="grid gap-6 p-4 md:grid-cols-2">
        <TrendChart
          title={t('admin.analytics.charts.activeUsers')}
          kind="line"
          points={active.points}
          ticks={active.ticks}
          max={active.max}
          emptyLabel={t('admin.analytics.charts.empty')}
          testId="chart-active-users"
        />
        <TrendChart
          title={t('admin.analytics.charts.listings')}
          kind="column"
          points={listings.points}
          ticks={listings.ticks}
          max={listings.max}
          emptyLabel={t('admin.analytics.charts.empty')}
          testId="chart-listings"
        />
      </Card>

      <div className="grid gap-6 lg:grid-cols-[2fr_3fr]">
        <Card className="flex flex-col gap-3" data-testid="analytics-funnel">
          <div>
            <h2 className="text-lg font-semibold">{t('admin.analytics.funnel.title')}</h2>
            <p className="text-sm text-muted-foreground">{t('admin.analytics.funnel.body')}</p>
          </div>
          <ol className="flex flex-col gap-3">
            {funnel.map((stage, index) => (
              <li
                key={stage.key}
                className="flex flex-col gap-1"
                data-testid={`funnel-${stage.key}`}
              >
                {index > 0 ? (
                  <span className="text-xs text-muted-foreground">
                    {stage.rate === null
                      ? t('admin.analytics.funnel.noRate')
                      : t('admin.analytics.funnel.rate', { rate: stage.rate / 10_000 })}
                  </span>
                ) : null}
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span>{t(`admin.analytics.metrics.${stage.key}`)}</span>
                  <span className="font-semibold tabular-nums">{format.number(stage.count)}</span>
                </div>
                <div className="h-2 rounded-full bg-muted">
                  <div
                    className="h-2 rounded-full bg-chart"
                    style={{ width: `${funnelBars[index] ?? 0}%` }}
                  />
                </div>
              </li>
            ))}
          </ol>
          <p className="text-sm" data-testid="funnel-overall">
            {data.funnel.viewToOrderBp === null
              ? t('admin.analytics.funnel.noOverall')
              : t('admin.analytics.funnel.overall', {
                  rate: data.funnel.viewToOrderBp / 10_000,
                })}
          </p>
        </Card>

        <Card className="flex flex-col gap-3" data-testid="analytics-categories">
          <div>
            <h2 className="text-lg font-semibold">
              {data.category
                ? t('admin.analytics.categories.titleOf', { name: data.category.name })
                : t('admin.analytics.categories.title')}
            </h2>
            <p className="text-sm text-muted-foreground">{t('admin.analytics.categories.body')}</p>
          </div>
          {rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('admin.analytics.categories.empty')}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-muted-foreground">
                    <th scope="col" className="py-1 pr-3 font-medium">
                      {t('admin.analytics.categories.name')}
                    </th>
                    {CATEGORY_METRICS.map((metric) => (
                      <th key={metric} scope="col" className="py-1 pr-3 text-right font-medium">
                        {t(`admin.analytics.metrics.${metric}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, index) => (
                    <tr
                      key={row.id}
                      className="border-t border-border"
                      data-testid="analytics-category"
                    >
                      <th scope="row" className="py-1.5 pr-3 text-left font-normal">
                        {row.hasChildren ? (
                          <Link
                            href={analyticsHref(base, data.range, row.id)}
                            className="text-primary hover:underline"
                          >
                            {row.name}
                          </Link>
                        ) : (
                          row.name
                        )}
                      </th>
                      {CATEGORY_METRICS.map((metric) =>
                        metric === 'gmvMinor' ? (
                          <td key={metric} className="py-1.5 pr-3">
                            <div className="flex items-center justify-end gap-2">
                              <div className="h-2 w-20 rounded-full bg-muted">
                                <div
                                  className="h-2 rounded-full bg-chart"
                                  style={{ width: `${shares[index] ?? 0}%` }}
                                />
                              </div>
                              <span className="tabular-nums">{money(row.gmvMinor)}</span>
                            </div>
                          </td>
                        ) : (
                          <td key={metric} className="py-1.5 pr-3 text-right tabular-nums">
                            {format.number(row[metric])}
                          </td>
                        ),
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <details className="rounded-lg border border-border p-4">
        <summary className="cursor-pointer text-sm font-semibold">
          {t('admin.analytics.table')}
        </summary>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm" data-testid="analytics-daily">
            <thead>
              <tr className="text-left text-muted-foreground">
                <th scope="col" className="py-1 pr-4 font-medium">
                  {t('admin.analytics.day')}
                </th>
                <th scope="col" className="py-1 pr-4 text-right font-medium">
                  {t('admin.analytics.charts.activeUsers')}
                </th>
                <th scope="col" className="py-1 pr-4 text-right font-medium">
                  {t('admin.analytics.metrics.newUsers')}
                </th>
                {CATEGORY_METRICS.map((metric) => (
                  <th key={metric} scope="col" className="py-1 pr-4 text-right font-medium">
                    {t(`admin.analytics.metrics.${metric}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.daily.map((row) => (
                <tr key={row.day} className="border-t border-border">
                  <th scope="row" className="py-1 pr-4 text-left font-normal">
                    {format.day(row.day)}
                  </th>
                  <td className="py-1 pr-4 text-right tabular-nums">
                    {row.activeUsers === null ? noData : format.number(row.activeUsers)}
                  </td>
                  <td className="py-1 pr-4 text-right tabular-nums">
                    {format.number(row.newUsers)}
                  </td>
                  {CATEGORY_METRICS.map((metric) => (
                    <td key={metric} className="py-1 pr-4 text-right tabular-nums">
                      {metric === 'gmvMinor' ? money(row.gmvMinor) : format.number(row[metric])}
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
