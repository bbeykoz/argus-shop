import type { PriceInsightConfig, PriceVerdict } from '@argus/config';
import { formatCount, formatMoney } from '@argus/i18n';
import type { Locale } from '@argus/types';
import { Alert, cn } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { GAUGE_BANDS, gaugePosition, type PriceInsightView } from '../../lib/price-insight';

const TONE: Readonly<Record<PriceVerdict, string>> = {
  suspicious: 'bg-warning text-warning-foreground',
  great: 'bg-trust text-trust-foreground',
  good: 'bg-trust-muted text-trust',
  fair: 'bg-info text-info-foreground',
  high: 'bg-danger-muted text-danger',
};
const BAND: Readonly<Record<(typeof GAUGE_BANDS)[number], string>> = {
  great: 'bg-trust',
  good: 'bg-trust/55',
  fair: 'bg-chart',
  high: 'bg-danger',
};

/**
 * "Bu fiyat iyi mi?" (rakip 1, ADR-0118): ilanın fiyatı benzer yayındaki ilanların ortancasıyla
 * karşılaştırılır. Karar yazıyla da söylenir; renk ve iğne yardımcıdır. Çok ucuz ilan övülmez,
 * dolandırıcılığa karşı uyarı gösterilir.
 */
export async function PriceInsight({
  insight,
  limits,
  locale,
}: {
  readonly insight: PriceInsightView;
  readonly limits: PriceInsightConfig;
  readonly locale: Locale;
}) {
  const t = await getTranslations('web.detail.insight');
  const { verdict, differenceBasisPoints: difference } = insight;
  const money = (value: PriceInsightView['low']) => formatMoney(value, locale, { trimZeros: true });
  const range = { low: money(insight.low), high: money(insight.high) };
  return (
    <section
      aria-labelledby="price-insight-title"
      className="flex flex-col gap-3 rounded-xl border border-border bg-muted/40 p-4"
      data-testid="price-insight"
      data-verdict={verdict}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="price-insight-title" className="text-sm font-semibold">
          {t('title')}
        </h2>
        <span className={cn('rounded-full px-3 py-1 text-xs font-bold', TONE[verdict])}>
          {t(`verdict.${verdict}`)}
        </span>
      </div>
      <div aria-hidden className="relative pt-3">
        <span
          className="absolute top-0 h-0 w-0 -translate-x-1/2 border-x-[7px] border-t-[9px] border-x-transparent border-t-foreground"
          style={{ left: `${gaugePosition(difference, limits)}%` }}
        />
        <div className="grid grid-cols-4 gap-0.5">
          {GAUGE_BANDS.map((band) => (
            <div key={band} className="flex flex-col gap-1.5">
              <span
                className={cn(
                  'h-2.5',
                  BAND[band],
                  band === GAUGE_BANDS[0] && 'rounded-l-full',
                  band === GAUGE_BANDS.at(-1) && 'rounded-r-full',
                )}
              />
              <span
                className={cn(
                  'text-center text-[0.6875rem] leading-tight',
                  band === verdict ? 'font-bold' : 'text-muted-foreground',
                )}
              >
                {t(`band.${band}`)}
              </span>
            </div>
          ))}
        </div>
      </div>
      <p className="text-sm">
        {t(Math.abs(difference) < 100 ? 'same' : difference < 0 ? 'cheaper' : 'pricier', {
          value: Math.abs(difference) / 10_000,
        })}{' '}
        <span className="text-muted-foreground">
          {t(insight.basis === 'AREA' ? 'typicalArea' : 'typical', range)}
        </span>
      </p>
      {verdict === 'suspicious' ? (
        <Alert tone="warning" data-testid="price-insight-warning">
          {t('suspicious')}
        </Alert>
      ) : null}
      <p className="text-xs text-muted-foreground">
        {t(`scope.${insight.scope}`, {
          shown: formatCount(insight.count, locale),
          place: insight.place ?? '',
        })}{' '}
        {t('note')}
      </p>
    </section>
  );
}
