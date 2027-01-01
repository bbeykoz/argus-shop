import { getMarketConfig, nextSellerLevel } from '@argus/config';
import { formatCount, formatDate, formatMoney, slugify } from '@argus/i18n';
import { listingSlugParam } from '@argus/types';
import { Alert, Badge, buttonVariants, Card, cn, trendOf } from '@argus/ui';
import { TrendChart } from '@argus/ui/trend-chart';
import { getTranslations } from 'next-intl/server';
import { Section } from '../../../../components/page-shell';
import { SellerLevelPath } from '../../../../components/store/seller-level';
import { CategoryIcon } from '../../../../components/world/category-icon';
import { Link } from '../../../../i18n/navigation';
import {
  changeOf,
  isQuiet,
  previousOf,
  SELLER_METRICS,
  SUMMARY_DAYS,
  summaryQuery,
  tipHref,
  type SellerMetric,
  type SellerSummary,
} from '../../../../lib/seller-summary';
import type { PublicProfile } from '../../../../lib/store';
import { api } from '../../../../server/api';
import { pageContext } from '../../../../server/context';
import { requireUser } from '../../../../server/require-user';

const LOOK: Readonly<Record<SellerMetric, { readonly icon: string; readonly tint: string }>> = {
  views: { icon: 'search', tint: '#0369a1' },
  favorites: { icon: 'heart', tint: '#db2777' },
  conversations: { icon: 'mail', tint: '#2563eb' },
  orders: { icon: 'shopping-bag', tint: '#c2410c' },
  netMinor: { icon: 'coins', tint: '#15803d' },
};
/** İlan satırında tutar ayrı yazılır; sayılar bu sırayla. */
const ROW_METRICS = ['views', 'favorites', 'conversations', 'orders'] as const;
const CHANGE_TONE = {
  up: 'text-trust',
  down: 'text-danger',
  flat: 'text-muted-foreground',
} as const;

/** Satış özeti (ADR-0125): dönem sayıları, iki günlük grafik ve ilan ilan ilgi. */
export default async function SalesPage({ searchParams }: PageProps<'/[locale]/account/sales'>) {
  const me = await requireUser('/account/sales');
  const { days } = await searchParams;
  const [t, tStatus, { locale }, result, profile] = await Promise.all([
    getTranslations('web.sales'),
    getTranslations('listing.status'),
    pageContext(),
    api<SellerSummary>(`/v1/me/seller-summary${summaryQuery(days)}`),
    // Seviye herkese açık profildekiyle aynıdır; özet yalnızca bir üst basamağa kalanı ekler.
    api<PublicProfile>(`/v1/users/${me.id}`, { auth: false }),
  ]);
  if (!result.ok || !result.data.enabled) {
    return (
      <Section title={t('title')} description={t('description')}>
        <Alert tone={result.ok ? 'info' : 'danger'}>
          {result.ok ? t('disabled') : result.error.message}
        </Alert>
      </Section>
    );
  }
  const data = result.data;
  const number = (value: number) => formatCount(value, locale);
  const money = (amountMinor: number) =>
    formatMoney({ amountMinor, currency: data.currency }, locale);
  const valueOf = (metric: SellerMetric, amount: number) =>
    metric === 'netMinor' ? money(amount) : number(amount);
  // Gün, marketin takvim günüdür: UTC gece yarısı olarak okunup UTC'de biçimlenir.
  const day = (value: string) => formatDate(new Date(`${value}T00:00:00Z`), locale, 'UTC');
  const noData = '—';
  // Bugün bitmedi: grafikte sonuncu gün olarak düşüş gibi görünmesin, sayısı ayrıca yazılır.
  const today = data.daily.at(-1);
  const finished = data.daily.slice(0, -1);
  const views = trendOf(finished, (row) => row.views, { day, number, noData });
  // Eksen tam birimle (lira/avro) ve kısa yazılır; ipucunda para birimiyle tam tutar vardır.
  const sales = trendOf(finished, (row) => row.netMinor / 100, {
    day,
    number: (value) => money(Math.round(value * 100)),
    tick: number,
    noData,
  });
  const quiet = isQuiet(data.totals);
  const { sellerLevels } = getMarketConfig(me.market);
  const standing = profile.ok ? profile.data.stats : null;

  return (
    <>
      <Section title={t('title')} description={t('description')}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav aria-label={t('period')} className="flex flex-wrap gap-1">
            {SUMMARY_DAYS.map((value) => (
              <Link
                key={value}
                href={{ pathname: '/account/sales', query: { days: value } }}
                aria-current={value === data.days ? 'page' : undefined}
                className={cn(
                  'rounded-full px-3 py-1 text-sm',
                  value === data.days
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted hover:bg-muted/70',
                )}
                data-testid={`sales-days-${value}`}
              >
                {t('days', { days: value })}
              </Link>
            ))}
          </nav>
          <p className="text-sm text-muted-foreground">
            {t('range', { from: day(data.range.from), to: day(data.range.to) })}
          </p>
        </div>
        <ul className="grid grid-cols-2 gap-3 xl:grid-cols-5">
          {SELLER_METRICS.map((metric) => {
            const change = changeOf(data.change[metric]);
            const previous = previousOf(data.totals[metric], data.change[metric]);
            return (
              <li key={metric} className="last:max-xl:col-span-2">
                <div
                  className="flex h-full flex-col gap-2 rounded-2xl border border-border bg-card p-3"
                  data-testid={`sales-${metric}`}
                >
                  <div className="flex items-center gap-2">
                    <CategoryIcon
                      icon={LOOK[metric].icon}
                      tint={LOOK[metric].tint}
                      className="size-8 rounded-lg shadow-none"
                    />
                    <span className="text-xs text-muted-foreground">{t(`metrics.${metric}`)}</span>
                  </div>
                  <span className="text-xl font-black tabular-nums leading-tight [overflow-wrap:anywhere]">
                    {valueOf(metric, data.totals[metric])}
                  </span>
                  <span
                    className={cn(
                      'text-xs',
                      change ? CHANGE_TONE[change.direction] : 'text-muted-foreground',
                    )}
                  >
                    {previous !== null
                      ? t('change.from', { value: valueOf(metric, previous) })
                      : change
                        ? t(`change.${change.direction}`, { rate: change.rate })
                        : t('change.none')}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
        {quiet ? (
          <p className="text-sm text-muted-foreground" data-testid="sales-quiet">
            {t('quiet')}
          </p>
        ) : null}
        <p className="text-xs text-muted-foreground">{t('note')}</p>
      </Section>

      {quiet ? null : (
        <Card className="flex flex-col gap-4">
          <div className="grid gap-6 xl:grid-cols-2">
            <TrendChart
              title={t('charts.views')}
              kind="line"
              points={views.points}
              ticks={views.ticks}
              max={views.max}
              emptyLabel={t('charts.empty')}
              testId="chart-views"
            />
            <TrendChart
              title={t('charts.sales')}
              kind="column"
              points={sales.points}
              ticks={sales.ticks}
              max={sales.max}
              emptyLabel={t('charts.empty')}
              testId="chart-sales"
            />
          </div>
          {today ? (
            <p className="text-sm text-muted-foreground" data-testid="sales-today">
              {t('today', {
                views: number(today.views),
                orders: number(today.orders),
                net: money(today.netMinor),
              })}
            </p>
          ) : null}
          <details>
            <summary className="cursor-pointer text-sm font-semibold text-primary">
              {t('table')}
            </summary>
            <div
              className="mt-3 max-h-96 overflow-auto"
              role="region"
              aria-label={t('table')}
              tabIndex={0}
            >
              <table className="w-full text-sm" data-testid="sales-table">
                <thead className="sticky top-0 bg-card-solid text-left text-xs text-muted-foreground">
                  <tr>
                    <th scope="col" className="py-2 pr-3 font-medium">
                      {t('day')}
                    </th>
                    {SELLER_METRICS.map((metric) => (
                      <th key={metric} scope="col" className="px-2 py-2 text-right font-medium">
                        {t(`metrics.${metric}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.daily.toReversed().map((row) => (
                    <tr key={row.day} className="border-t border-border tabular-nums">
                      <th
                        scope="row"
                        className="whitespace-nowrap py-1.5 pr-3 text-left font-normal"
                      >
                        {day(row.day)}
                      </th>
                      {SELLER_METRICS.map((metric) => (
                        <td key={metric} className="whitespace-nowrap px-2 py-1.5 text-right">
                          {valueOf(metric, row[metric])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </Card>
      )}

      {standing ? (
        <SellerLevelPath
          level={standing.level}
          sales={standing.totalSales}
          next={nextSellerLevel(standing, sellerLevels)}
          rules={sellerLevels}
          windowDays={standing.windowDays}
        />
      ) : null}

      <Section title={t('listings.title')} description={t('listings.description')}>
        {data.listings.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <p className="text-sm text-muted-foreground" data-testid="sales-no-listings">
              {t('listings.empty')}
            </p>
            <Link href="/post-listing" className={buttonVariants({ size: 'sm' })}>
              {t('listings.new')}
            </Link>
          </div>
        ) : (
          <ul className="flex flex-col divide-y divide-border" data-testid="sales-listings">
            {data.listings.map((item) => (
              <li
                key={item.id}
                className="grid gap-3 py-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center"
              >
                <div className="flex min-w-0 gap-3">
                  {item.cover ? (
                    // Depodaki 320 px küçük görsel.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.cover}
                      alt=""
                      width={64}
                      height={64}
                      loading="lazy"
                      className="size-16 shrink-0 rounded-md bg-muted object-cover"
                    />
                  ) : (
                    <div aria-hidden className="size-16 shrink-0 rounded-md bg-muted" />
                  )}
                  <div className="flex min-w-0 flex-col items-start gap-1">
                    {item.status === 'ACTIVE' || item.status === 'SOLD' ? (
                      <Link
                        href={{
                          pathname: '/listing/[slug]',
                          params: { slug: listingSlugParam(slugify(item.title), item.id) },
                        }}
                        className="line-clamp-1 font-semibold hover:underline"
                      >
                        {item.title}
                      </Link>
                    ) : (
                      <p className="line-clamp-1 font-semibold">{item.title}</p>
                    )}
                    <p className="flex flex-wrap items-center gap-2 text-sm">
                      <Badge tone={item.status === 'ACTIVE' ? 'trust' : 'neutral'}>
                        {tStatus(item.status)}
                      </Badge>
                      {item.price ? formatMoney(item.price, locale) : null}
                    </p>
                    {item.tip ? (
                      <Link
                        href={tipHref(item.id, item.tip)}
                        className="text-sm font-medium text-accent hover:underline"
                        data-testid="sales-tip"
                      >
                        {t(`tips.${item.tip}`)}
                      </Link>
                    ) : null}
                  </div>
                </div>
                <dl className="grid grid-cols-4 gap-2 text-center lg:w-96">
                  {ROW_METRICS.map((metric) => (
                    <div key={metric} className="flex flex-col-reverse">
                      <dt className="truncate text-xs text-muted-foreground">
                        {t(`short.${metric}`)}
                      </dt>
                      <dd className="text-lg font-bold tabular-nums">{number(item[metric])}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
