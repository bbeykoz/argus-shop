'use client';

import { formatMoney, formatNumber } from '@argus/i18n/client';
import type { Locale } from '@argus/types';
import { Badge, cn } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { byAttention, pricePercent, type PriceSheetProduct } from '../../lib/price-sheet';

type State = 'faulty' | 'applied' | 'skipped' | 'large' | 'ready';
const TONES = {
  faulty: 'accent',
  large: 'accent',
  applied: 'trust',
  ready: 'trust',
  skipped: 'neutral',
} as const;

function stateOf(product: PriceSheetProduct, done: boolean): State {
  if (product.issues.length > 0) return 'faulty';
  if (done) return product.applied ? 'applied' : 'skipped';
  return product.large ? 'large' : 'ready';
}

/** Dosyadaki değişiklikler: eski değer çizili, yenisi yanında; bakılacaklar üstte. */
export function PriceTable({
  products,
  locale,
  done,
}: {
  readonly products: readonly PriceSheetProduct[];
  readonly locale: Locale;
  readonly done: boolean;
}) {
  const t = useTranslations('web.priceSheet');
  const number = (value: number) => formatNumber(value, locale);
  /** İlanın kendi nedeni varsa o; stok değiştiyse güncel adet yazılır. */
  const reason = ({ code, message, now }: PriceSheetProduct['issues'][number]) =>
    message ?? t(`issues.${code}`, { now: number(now ?? 0) });
  return (
    <ul
      tabIndex={0}
      aria-label={t('list')}
      className="flex max-h-[32rem] flex-col divide-y divide-border overflow-auto rounded-xl border border-border"
      data-testid="price-products"
    >
      {byAttention(products).map((product) => {
        const state = stateOf(product, done);
        return (
          <li
            key={product.line}
            className={cn(
              'flex flex-col gap-1 p-3',
              state === 'faulty' && 'bg-danger/10',
              state === 'large' && 'bg-accent/10',
            )}
            data-testid="price-product"
            data-state={state}
          >
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="font-mono text-xs text-muted-foreground">
                {product.code || product.number}
              </span>
              <span className="min-w-0 flex-1 basis-48 truncate font-medium">{product.title}</span>
              <Badge tone={TONES[state]}>{t(`state.${state}`)}</Badge>
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
              {product.prices.map((price) => {
                const percent = pricePercent(price);
                return (
                  <p key={price.label} className="flex flex-wrap items-baseline gap-x-2">
                    {price.label ? (
                      <span className="text-muted-foreground">{price.label}</span>
                    ) : null}
                    {price.from ? (
                      <s className="text-muted-foreground">{formatMoney(price.from, locale)}</s>
                    ) : null}
                    <strong>{formatMoney(price.to, locale)}</strong>
                    {percent === null ? null : (
                      <span
                        className={cn(
                          'text-xs font-semibold',
                          percent < 0 ? 'text-trust' : 'text-accent',
                        )}
                      >
                        {t(percent < 0 ? 'down' : 'up', { percent: Math.abs(percent) })}
                      </span>
                    )}
                  </p>
                );
              })}
              {product.stocks.map((stock) => (
                <p key={stock.label} className="flex flex-wrap items-baseline gap-x-2">
                  <span className="text-muted-foreground">
                    {stock.label ? t('stockOf', { label: stock.label }) : t('stock')}
                  </span>
                  {stock.from === null ? null : (
                    <s className="text-muted-foreground">{number(stock.from)}</s>
                  )}
                  <strong>{number(stock.to)}</strong>
                </p>
              ))}
            </div>
            {product.issues.length > 0 ? (
              <ul className="list-inside list-disc text-sm text-danger">
                {product.issues.map((issue, i) => (
                  <li key={i}>
                    {t('issue', {
                      line: issue.line,
                      column: issue.column,
                      reason: reason(issue),
                    })}
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
