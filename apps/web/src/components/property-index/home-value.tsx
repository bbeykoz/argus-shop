'use client';

import { formatMoney } from '@argus/i18n/client';
import type { Locale } from '@argus/types';
import { buttonVariants, Card } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { Link } from '../../i18n/navigation';
import type { MoneyView } from '../../lib/listing-api';
import {
  homeEstimate,
  INDEX_KINDS,
  type IndexKind,
  type IndexStat,
} from '../../lib/property-index';

const AREA = { min: 30, max: 300, step: 5, start: 100 };

/** "Evinin değeri": metrekare seçilir, bu yerdeki ilanların aralığı tutara çevrilir (ADR-0132). */
export function HomeValue({
  place,
  stats,
  locale,
}: {
  readonly place: string;
  readonly stats: Readonly<Record<IndexKind, IndexStat | null>>;
  readonly locale: Locale;
}) {
  const t = useTranslations('web.propertyIndex.value');
  const [area, setArea] = useState(AREA.start);
  const id = useId();
  const money = (value: MoneyView) => formatMoney(value, locale, { trimZeros: true });
  const size = t('area', { area });
  return (
    <Card className="flex flex-col gap-5" data-testid="home-value">
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-bold sm:text-2xl">{t('title')}</h2>
        <p className="text-sm text-muted-foreground">{t('lead', { place })}</p>
      </div>
      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-3">
          <label htmlFor={id} className="text-sm font-medium">
            {t('label')}
          </label>
          <output htmlFor={id} className="text-2xl font-black tabular-nums">
            {size}
          </output>
        </div>
        <input
          id={id}
          type="range"
          min={AREA.min}
          max={AREA.max}
          step={AREA.step}
          value={area}
          onChange={(event) => setArea(Number(event.target.value))}
          aria-valuetext={size}
          className="h-6 w-full accent-chart"
          data-testid="home-value-area"
        />
      </div>
      <dl className="grid gap-3 sm:grid-cols-2">
        {INDEX_KINDS.map((kind) => {
          const stat = stats[kind];
          const estimate = stat && homeEstimate(stat, area);
          return (
            <div key={kind} className="flex flex-col gap-1 rounded-xl bg-muted p-4">
              <dt className="text-sm text-muted-foreground">{t(kind)}</dt>
              <dd className="flex flex-col gap-1" data-testid={`home-value-${kind}`}>
                {estimate ? (
                  <>
                    <strong className="text-xl font-black tabular-nums [overflow-wrap:anywhere] sm:text-2xl">
                      {money(estimate.median)}
                    </strong>
                    <span className="text-sm tabular-nums">
                      {t('range', { low: money(estimate.low), high: money(estimate.high) })}
                    </span>
                  </>
                ) : (
                  <span className="text-sm">{t('unknown')}</span>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-sm text-xs text-muted-foreground">{t('note')}</p>
        <Link href="/post-listing" prefetch={false} className={buttonVariants({ size: 'sm' })}>
          {t('sell')}
        </Link>
      </div>
    </Card>
  );
}
