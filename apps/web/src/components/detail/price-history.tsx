'use client';

import { formatDate, formatMoney } from '@argus/i18n/client';
import type { Currency, Locale } from '@argus/types';
import { Button } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useRef } from 'react';
import { chartPoints, priceSteps, type PricePoint } from '../../lib/price-history';

const BOX = { width: 320, height: 140, pad: 14 };

/**
 * Fiyat geçmişi (giydirme b2, şaşırtma 2): fiyatın yanındaki düğme küçük bir çizgi grafik ve
 * değişim tablosu açar. Tek seri: açıklama yok; değerler tabloda da yazılıdır.
 */
export function PriceHistory({
  points,
  currency,
  locale,
  timeZone,
}: {
  readonly points: readonly PricePoint[];
  readonly currency: Currency;
  readonly locale: Locale;
  readonly timeZone: string;
}) {
  const t = useTranslations('web.detail.priceHistory');
  const dialog = useRef<HTMLDialogElement>(null);
  if (points.length < 2) return null;
  const xy = chartPoints(points, BOX);
  const steps = priceSteps(points);
  const money = (amountMinor: number) => formatMoney({ amountMinor, currency }, locale);
  const day = (at: string) => formatDate(new Date(at), locale, timeZone);
  const path = xy.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`).join(' ');
  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border text-muted-foreground transition-colors hover:border-chart hover:text-chart focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={t('open')}
        title={t('open')}
        data-testid="price-history-open"
      >
        <svg
          aria-hidden
          viewBox="0 0 20 20"
          width={16}
          height={16}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path d="M3 15l4-5 3 3 6-8" />
          <path d="M3 18h14" />
        </svg>
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="price-history-title"
        className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl border border-border bg-card-solid p-0 text-foreground backdrop:bg-black/60"
        data-testid="price-history"
      >
        <div className="flex flex-col gap-4 p-5">
          <h2 id="price-history-title" className="text-lg font-semibold">
            {t('title')}
          </h2>
          <svg
            viewBox={`0 0 ${BOX.width} ${BOX.height}`}
            className="w-full"
            role="img"
            aria-label={t('chart')}
          >
            {/* Silik taban çizgileri: en yüksek ve en düşük fiyat. */}
            <g className="stroke-border" strokeWidth={1}>
              <line x1={BOX.pad} x2={BOX.width - BOX.pad} y1={BOX.pad} y2={BOX.pad} />
              <line
                x1={BOX.pad}
                x2={BOX.width - BOX.pad}
                y1={BOX.height - BOX.pad}
                y2={BOX.height - BOX.pad}
              />
            </g>
            <path
              d={path}
              fill="none"
              className="stroke-chart"
              strokeWidth={2}
              strokeLinejoin="round"
            />
            {xy.map((p, i) => (
              <circle
                key={`${points[i]!.at}-${i}`}
                cx={p.x}
                cy={p.y}
                r={4.5}
                strokeWidth={2}
                className="fill-chart stroke-card-solid"
              >
                <title>{`${day(points[i]!.at)}: ${money(points[i]!.amountMinor)}`}</title>
              </circle>
            ))}
          </svg>
          <table className="w-full text-sm" data-testid="price-history-table">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="pb-1 font-medium">
                  {t('date')}
                </th>
                <th scope="col" className="pb-1 text-right font-medium">
                  {t('price')}
                </th>
                <th scope="col" className="pb-1 text-right font-medium">
                  {t('change')}
                </th>
              </tr>
            </thead>
            <tbody>
              {steps.map((step, i) => (
                <tr key={`${step.at}-${i}`} className="border-t border-border">
                  <td className="py-1.5">{day(step.at)}</td>
                  <td className="py-1.5 text-right font-medium tabular-nums">
                    {money(step.amountMinor)}
                  </td>
                  <td
                    className={`py-1.5 text-right tabular-nums ${
                      step.changeBasisPoints === null
                        ? 'text-muted-foreground'
                        : step.changeBasisPoints < 0
                          ? 'text-trust'
                          : 'text-danger'
                    }`}
                  >
                    {step.changeBasisPoints === null
                      ? t('first')
                      : t(step.changeBasisPoints < 0 ? 'down' : 'up', {
                          value: Math.abs(step.changeBasisPoints) / 10_000,
                        })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Button type="button" variant="outline" onClick={() => dialog.current?.close()}>
            {t('close')}
          </Button>
        </div>
      </dialog>
    </>
  );
}
