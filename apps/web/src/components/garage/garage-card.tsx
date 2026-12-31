import { formatCount, formatDate, formatMoney } from '@argus/i18n';
import type { Locale } from '@argus/types';
import { buttonVariants, Card, cn, trendOf } from '@argus/ui';
import { TrendChart } from '@argus/ui/trend-chart';
import { getTranslations } from 'next-intl/server';
import { Link } from '../../i18n/navigation';
import {
  dateTone,
  garageShape,
  hasChart,
  type DateTone,
  type GarageDate,
  type GarageItem,
} from '../../lib/garage';
import type { MoneyView } from '../../lib/listing-api';
import { GarageActions } from './garage-actions';
import { GarageScene } from './garage-scene';

const TONE: Readonly<Record<DateTone, string>> = {
  unknown: 'border-dashed border-border text-muted-foreground',
  far: 'border-trust/40 bg-trust-muted text-foreground',
  near: 'border-warning-foreground/30 bg-warning text-warning-foreground',
  soon: 'border-danger/40 bg-danger-muted text-foreground',
  late: 'border-danger/40 bg-danger-muted text-foreground',
};

/** Garajdaki araç ya da ev: sahne, tahmini değer, değer grafiği, son günler ve ilana çevirme. */
export async function GarageCard({
  item,
  category,
  currency,
  locale,
}: {
  readonly item: GarageItem;
  readonly category: { readonly key: string; readonly name: string } | undefined;
  readonly currency: MoneyView['currency'];
  readonly locale: Locale;
}) {
  const t = await getTranslations('web.garage');
  const money = (value: MoneyView) => formatMoney(value, locale, { trimZeros: true });
  const { estimate, nextYear, change } = item;
  const name = item.name ?? item.title;
  const home = item.kind === 'HOME';
  // Addaki bilgi yeniden yazılmaz.
  const inTitle = home ? ['rooms', 'area'] : ['brand', 'series', 'model'];
  const facts = item.facts.filter((fact) => !inTitle.includes(fact.key));
  const place = item.place?.map((level) => level.name).join(' / ');
  const details = [
    ...(item.name ? [item.title] : []),
    ...facts.map((fact) => fact.text),
    ...(place ? [place] : []),
  ];
  const id = `garage-${item.id}`;
  return (
    <Card
      className="flex flex-col gap-5 overflow-hidden p-0"
      role="article"
      aria-labelledby={id}
      data-testid="garage-item"
      data-kind={item.kind}
    >
      <div className="relative">
        <GarageScene shape={garageShape(category?.key)} seed={item.title} />
        {category ? (
          <span className="absolute left-4 top-4 rounded-full bg-black/60 px-3 py-1 text-xs font-bold text-white">
            {home ? t('home') : category.name}
          </span>
        ) : null}
      </div>
      <div className="flex flex-col gap-6 px-4 pb-5 sm:px-6">
        <div className="flex flex-col gap-1">
          <h3 id={id} className="text-xl font-extrabold tracking-tight sm:text-2xl">
            {name}
          </h3>
          <p className="text-sm text-muted-foreground">{details.join(' · ')}</p>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-3">
            <p className="text-sm font-semibold text-muted-foreground">{t('value.label')}</p>
            {estimate ? (
              <>
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <strong
                    className="text-3xl font-black tabular-nums tracking-tight [overflow-wrap:anywhere] sm:text-4xl"
                    data-testid="garage-value"
                  >
                    {money(estimate.value)}
                  </strong>
                  {change && change.basisPoints !== 0 ? (
                    <span
                      className={cn(
                        'rounded-full px-2.5 py-0.5 text-sm font-bold',
                        change.basisPoints > 0
                          ? 'bg-trust-muted text-trust'
                          : 'bg-danger-muted text-danger',
                      )}
                      data-testid="garage-change"
                    >
                      {t(change.basisPoints > 0 ? 'value.up' : 'value.down', {
                        rate: Math.abs(change.basisPoints) / 10_000,
                      })}
                    </span>
                  ) : null}
                </p>
                <p className="text-sm">
                  {t('value.range', { low: money(estimate.low), high: money(estimate.high) })}
                </p>
                <p className="text-xs text-muted-foreground">
                  {t('value.basis', { count: estimate.count })}
                </p>
                {nextYear ? (
                  <p
                    className="rounded-xl bg-muted px-4 py-3 text-sm"
                    data-testid="garage-next-year"
                  >
                    {t('value.nextYear', { value: money(nextYear) })}
                  </p>
                ) : null}
              </>
            ) : (
              <p className="rounded-xl bg-muted px-4 py-3 text-sm" data-testid="garage-no-value">
                {t('value.unknown')}
              </p>
            )}
          </div>
          <div className="min-w-0">
            {hasChart(item) ? (
              <Chart
                currency={currency}
                item={item}
                locale={locale}
                title={t('value.chart')}
                empty={t('value.none')}
              />
            ) : estimate ? (
              <p className="flex h-full min-h-32 items-center justify-center rounded-xl border border-dashed border-border px-6 py-8 text-center text-sm text-muted-foreground">
                {t('value.waiting')}
              </p>
            ) : null}
          </div>
        </div>

        <ul
          className="grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-2"
          aria-label={t('dates.label')}
        >
          {item.dates.map((date) => (
            <li
              key={date.kind}
              className={cn(
                'flex flex-col gap-0.5 rounded-xl border px-4 py-3',
                TONE[dateTone(date.daysLeft)],
              )}
              data-testid={`garage-date-${date.kind}`}
            >
              <span className="text-xs font-semibold">{t(`dates.${date.kind}`)}</span>
              <span className="text-base font-extrabold">{left(date)}</span>
              {date.dueOn ? (
                <span className="text-xs">
                  {formatDate(new Date(`${date.dueOn}T00:00:00Z`), locale, 'UTC')}
                </span>
              ) : null}
            </li>
          ))}
        </ul>

        <div className="flex flex-wrap items-center gap-2">
          <GarageActions
            id={item.id}
            listingId={item.listing?.id ?? null}
            draft={item.listing?.status === 'DRAFT'}
          />
          <Link
            href={{ pathname: '/account/garage', query: { edit: item.id } }}
            className={buttonVariants({ variant: 'outline' })}
            data-testid="garage-edit"
          >
            {t('edit')}
          </Link>
        </div>
      </div>
    </Card>
  );

  function left({ daysLeft }: GarageDate): string {
    if (daysLeft === null) return t('dates.unknown');
    return daysLeft < 0 ? t('dates.late') : t('dates.left', { days: daysLeft });
  }
}

function Chart({
  item,
  currency,
  locale,
  title,
  empty,
}: {
  readonly item: GarageItem;
  readonly currency: MoneyView['currency'];
  readonly locale: Locale;
  readonly title: string;
  readonly empty: string;
}) {
  const trend = trendOf(
    item.history.map((point) => ({ day: point.week, value: point.amountMinor })),
    (row) => (row.value === null ? null : row.value / 100),
    {
      day: (value) => formatDate(new Date(`${value}T00:00:00Z`), locale, 'UTC'),
      number: (value) =>
        formatMoney({ amountMinor: Math.round(value * 100), currency }, locale, {
          trimZeros: true,
        }),
      tick: (value) => formatCount(value, locale),
      noData: '—',
    },
  );
  return (
    <TrendChart
      title={title}
      kind="line"
      points={trend.points}
      ticks={trend.ticks}
      max={trend.max}
      emptyLabel={empty}
      testId="garage-chart"
    />
  );
}
