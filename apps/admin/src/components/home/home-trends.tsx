import type { Market } from '@argus/types';
import { Card, cn } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { Link } from '../../i18n/navigation';
import { changeOf, trendOf } from '../../lib/analytics';
import { marketSegment } from '../../lib/staff';
import { loadAnalytics } from '../../server/analytics';
import { formatters } from '../../server/format';
import { TrendChart } from '../analytics/trend-chart';

const METRICS = ['gmvMinor', 'orders', 'newUsers', 'listings'] as const;
const CHANGE_TONE = {
  up: 'text-trust',
  down: 'text-danger',
  flat: 'text-muted-foreground',
} as const;

/** Son 30 gün (analitik panosunun varsayılan dönemi): dört ölçü ve iki grafik. */
export async function HomeTrends({ market }: { readonly market: Market }) {
  const [t, tAnalytics, format, result] = await Promise.all([
    getTranslations('admin.home.trends'),
    getTranslations('admin.analytics'),
    formatters(market),
    loadAnalytics(market, {}),
  ]);
  if (!result.ok || !result.data.enabled) return null;
  const data = result.data;
  const trend = { day: format.day, number: format.number, noData: tAnalytics('noData') };
  const orders = trendOf(data.daily, (row) => row.orders, trend);
  const visitors = trendOf(data.daily, (row) => row.activeUsers, trend);
  const value = (metric: (typeof METRICS)[number]) =>
    metric === 'gmvMinor'
      ? format.money({ amountMinor: data.totals.gmvMinor, currency: data.currency })
      : format.number(data.totals[metric]);
  return (
    <section className="flex flex-col gap-3" aria-labelledby="home-trends">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="home-trends" className="text-lg font-semibold">
          {t('title', { from: format.day(data.range.from), to: format.day(data.range.to) })}
        </h2>
        <Link
          href={`/${marketSegment(market)}/analytics`}
          className="text-sm font-medium text-primary hover:underline"
        >
          {t('more')}
        </Link>
      </div>
      <ul className="grid grid-cols-[repeat(auto-fit,minmax(13rem,1fr))] gap-3">
        {METRICS.map((metric) => {
          const change = changeOf(data.change[metric]);
          return (
            <li key={metric}>
              <Card className="flex h-full flex-col gap-1 p-4" data-testid={`home-${metric}`}>
                <span className="text-sm text-muted-foreground">
                  {tAnalytics(`metrics.${metric}`)}
                </span>
                <span className="text-2xl font-extrabold tabular-nums [overflow-wrap:anywhere]">
                  {value(metric)}
                </span>
                <span
                  className={cn(
                    'text-xs',
                    change ? CHANGE_TONE[change.direction] : 'text-muted-foreground',
                  )}
                >
                  {change
                    ? tAnalytics(`change.${change.direction}`, { rate: change.rate })
                    : tAnalytics('change.none')}
                </span>
              </Card>
            </li>
          );
        })}
      </ul>
      <Card className="grid gap-6 p-4 md:grid-cols-2">
        <TrendChart
          title={t('orders')}
          kind="column"
          points={orders.points}
          ticks={orders.ticks}
          max={orders.max}
          emptyLabel={tAnalytics('charts.empty')}
          testId="home-chart-orders"
        />
        <TrendChart
          title={tAnalytics('charts.activeUsers')}
          kind="line"
          points={visitors.points}
          ticks={visitors.ticks}
          max={visitors.max}
          emptyLabel={tAnalytics('charts.empty')}
          testId="home-chart-active-users"
        />
      </Card>
    </section>
  );
}
