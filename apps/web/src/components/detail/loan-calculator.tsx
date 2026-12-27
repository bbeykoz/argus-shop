'use client';

import {
  loanLimits,
  loanPlan,
  loanTerms,
  type LoanConfig,
  type LoanKind,
  type LoanProduct,
} from '@argus/config';
import { formatMoney, formatNumberInput, parseNumberInput } from '@argus/i18n/client';
import type { Locale } from '@argus/types';
import { Button, cn, Field, fieldAria, Input } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useId, useRef, useState } from 'react';
import type { MoneyView } from '../../lib/listing-api';

/** Açılışta önerilen peşinat; kredi sınırı daha fazlasını isterse o kullanılır. */
const DEFAULT_DOWN_PERCENT = 20;
const MAX_DOWN_PERCENT = 95;

function CalculatorIcon() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 20 20"
      width={16}
      height={16}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
    >
      <rect x="4" y="2.5" width="12" height="15" rx="2" />
      <path d="M7 6h6M7 10h.01M10 10h.01M13 10h.01M7 13.5h.01M10 13.5h.01M13 13.5h.01" />
    </svg>
  );
}

/**
 * Kredi hesaplama (rakip 1, ADR-0118): fiyatın yanındaki düğme örnek taksiti söyler, pencere
 * peşinat, vade ve oranla oynatır. Bilgi amaçlıdır: Argus kredi vermez ve başvuru almaz.
 */
export function LoanCalculator({
  price,
  kind,
  product,
  rateUnit,
  locale,
}: {
  readonly price: MoneyView;
  readonly kind: LoanKind;
  readonly product: LoanProduct;
  readonly rateUnit: LoanConfig['rateUnit'];
  readonly locale: Locale;
}) {
  const t = useTranslations('web.detail.loan');
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const limits = loanLimits(product, price.amountMinor);
  const terms = limits ? loanTerms(product, limits.maxMonths) : [];
  const minDown = limits
    ? Math.min(MAX_DOWN_PERCENT, Math.ceil(100 - (limits.maxMinor / price.amountMinor) * 100))
    : 0;
  const [down, setDown] = useState(Math.max(DEFAULT_DOWN_PERCENT, minDown));
  const [months, setMonths] = useState(terms[Math.floor((terms.length - 1) / 2)] ?? 0);
  const [rateText, setRateText] = useState(formatNumberInput(product.rateBps / 100, locale));
  if (!limits || terms.length === 0) return null;

  const rate = parseNumberInput(rateText, locale);
  const validRate = rate !== null && rate >= 0 && rate <= 100;
  const downMinor = Math.round((price.amountMinor * down) / 100);
  const principalMinor = price.amountMinor - downMinor;
  const planFor = (rateBps: number) =>
    loanPlan({ principalMinor, rateBps, rateUnit, taxBps: product.taxBps, months });
  const plan = planFor(validRate ? Math.round(rate * 100) : product.rateBps);
  const money = (amountMinor: number) =>
    formatMoney(
      { amountMinor: Math.round(amountMinor / 100) * 100, currency: price.currency },
      locale,
      { trimZeros: true },
    );
  const share = plan.totalMinor > 0 ? (principalMinor / plan.totalMinor) * 100 : 100;

  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className="inline-flex min-h-9 items-center gap-2 self-start rounded-full border border-chart/50 bg-chart/10 px-3 py-1.5 text-left text-sm font-medium transition-colors hover:border-chart hover:bg-chart/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring print:hidden"
        data-testid="loan-open"
      >
        <CalculatorIcon />
        {t('open', { amount: money(plan.monthlyMinor) })}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={`${id}-title`}
        className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-2xl border border-border bg-card-solid p-0 text-foreground backdrop:bg-black/60"
        data-testid="loan"
      >
        <div className="flex flex-col gap-5 p-5">
          <h2 id={`${id}-title`} className="text-lg font-semibold">
            {t(`title.${kind}`)}
          </h2>

          <div className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <label htmlFor={`${id}-down`} className="font-medium">
                {t('down')}
              </label>
              <span className="font-semibold tabular-nums">
                {t('downValue', { amount: money(downMinor), share: down / 100 })}
              </span>
            </div>
            <input
              id={`${id}-down`}
              type="range"
              min={minDown}
              max={MAX_DOWN_PERCENT}
              value={down}
              onChange={(event) => setDown(Number(event.target.value))}
              aria-valuetext={t('downValue', { amount: money(downMinor), share: down / 100 })}
              className="h-6 w-full accent-chart"
              data-testid="loan-down"
            />
          </div>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium">{t('term')}</legend>
            <div className="flex flex-wrap gap-2">
              {terms.map((term) => (
                <label
                  key={term}
                  className={cn(
                    'cursor-pointer rounded-full border px-3 py-1.5 text-sm transition-colors has-focus-visible:ring-2 has-focus-visible:ring-ring',
                    term === months
                      ? 'border-chart bg-chart/15 font-semibold'
                      : 'border-input hover:border-chart',
                  )}
                >
                  <input
                    type="radio"
                    name={`${id}-term`}
                    value={term}
                    checked={term === months}
                    onChange={() => setMonths(term)}
                    className="sr-only"
                  />
                  {t('months', { count: term })}
                </label>
              ))}
            </div>
          </fieldset>

          <Field
            id={`${id}-rate`}
            label={t(`rate.${rateUnit}`)}
            hint={
              product.taxBps > 0
                ? t('rateHintTax', { tax: product.taxBps / 10_000 })
                : t('rateHint')
            }
            error={validRate ? undefined : t('rateInvalid')}
          >
            <Input
              {...fieldAria(`${id}-rate`, !validRate, true)}
              inputMode="decimal"
              value={rateText}
              onChange={(event) => setRateText(event.target.value)}
              className="max-w-40"
              data-testid="loan-rate"
            />
          </Field>

          <div className="flex flex-col gap-3 rounded-xl border border-border bg-muted/40 p-4">
            <div aria-live="polite">
              <p className="text-sm text-muted-foreground">{t('monthly')}</p>
              <p
                className="text-3xl font-extrabold tabular-nums text-price"
                data-testid="loan-monthly"
              >
                {money(plan.monthlyMinor)}
              </p>
            </div>
            <div aria-hidden className="flex h-2.5 gap-0.5 overflow-hidden rounded-full">
              <span className="bg-chart transition-[width]" style={{ width: `${share}%` }} />
              <span className="flex-1 bg-warning-foreground" />
            </div>
            <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
              <dt className="flex items-center gap-2">
                <span aria-hidden className="h-2.5 w-2.5 rounded-full bg-chart" />
                {t('principal')}
              </dt>
              <dd className="text-right tabular-nums">{money(principalMinor)}</dd>
              <dt className="flex items-center gap-2">
                <span aria-hidden className="h-2.5 w-2.5 rounded-full bg-warning-foreground" />
                {t(product.taxBps > 0 ? 'costTax' : 'cost')}
              </dt>
              <dd className="text-right tabular-nums">{money(plan.costMinor)}</dd>
              <dt className="font-semibold">{t('total')}</dt>
              <dd className="text-right font-semibold tabular-nums">{money(plan.totalMinor)}</dd>
            </dl>
          </div>

          <p className="text-xs text-muted-foreground">
            {limits.maxMinor < price.amountMinor
              ? `${t('limit', {
                  share: limits.maxMinor / price.amountMinor,
                  count: limits.maxMonths,
                })} `
              : null}
            {t('note')}
          </p>
          <Button variant="outline" onClick={() => dialog.current?.close()}>
            {t('close')}
          </Button>
        </div>
      </dialog>
    </>
  );
}
