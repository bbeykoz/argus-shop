'use client';

import {
  hasRunningLoan,
  runningCost,
  typicalUse,
  type LoanConfig,
  type RunningCostCar,
  type RunningCostConfig,
} from '@argus/config';
import { formatMoney, formatNumberInput, parseNumberInput } from '@argus/i18n/client';
import type { Locale } from '@argus/types';
import { Button, Field, fieldAria, Input } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useId, useRef, useState } from 'react';
import type { MoneyView } from '../../lib/listing-api';

const MIN_KM = 2_000;
const MAX_KM = 50_000;
const KM_STEP = 1_000;
/** Kaskosu sık yapılan araç yaşı: açılışta işaretli. */
const CASCO_AGE = 10;

function WalletIcon() {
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
      strokeLinejoin="round"
    >
      <path d="M3 6.5A2.5 2.5 0 0 1 5.5 4H15v3M3 6.5V14a2 2 0 0 0 2 2h12V7H5.5M14 11.5h.01" />
    </svg>
  );
}

/**
 * Aracın aylık masrafı (ADR-0147): yakıt, vergi, sigorta, bakım. Kilometre, tüketim ve yakıt fiyatı
 * kullanıcınındır; kalan tutarlar market ayarındaki örneklerdir ve tahmin olduğu yazar.
 */
export function RunningCost({
  car,
  config,
  loan,
  currency,
  locale,
}: {
  readonly car: RunningCostCar;
  readonly config: RunningCostConfig;
  readonly loan: LoanConfig;
  readonly currency: MoneyView['currency'];
  readonly locale: Locale;
}) {
  const t = useTranslations('web.detail.runningCost');
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const use = typicalUse(config, car);
  const unit = config.fuels[car.fuel].unitMinor;
  const [km, setKm] = useState(config.yearlyKm);
  const [useText, setUseText] = useState(formatNumberInput(use / 10, locale));
  const [unitText, setUnitText] = useState(formatNumberInput(unit / 100, locale));
  const [casco, setCasco] = useState(car.age <= CASCO_AGE);
  const [withLoan, setWithLoan] = useState(false);

  const positive = (text: string) => {
    const value = parseNumberInput(text, locale);
    return value !== null && value > 0 && value < 10_000 ? value : null;
  };
  const ownUse = positive(useText);
  const ownUnit = positive(unitText);
  const cost = runningCost(config, loan, {
    car,
    yearlyKm: km,
    per100Tenths: ownUse === null ? use : ownUse * 10,
    unitMinor: ownUnit === null ? unit : ownUnit * 100,
    casco,
    loan: withLoan,
  });
  const money = (amountMinor: number, whole = true) =>
    formatMoney(
      { amountMinor: whole ? Math.round(amountMinor / 100) * 100 : amountMinor, currency },
      locale,
      { trimZeros: whole },
    );
  const largest = Math.max(1, ...cost.rows.map((row) => row.monthlyMinor));
  const unitName = t(`units.${car.fuel}`);
  const options = [
    { key: 'casco', checked: casco, set: setCasco },
    ...(hasRunningLoan(loan, car.priceMinor)
      ? [{ key: 'loan', checked: withLoan, set: setWithLoan } as const]
      : []),
  ] as const;

  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className="inline-flex min-h-9 items-center gap-2 self-start rounded-full border border-trust/50 bg-trust/10 px-3 py-1.5 text-left text-sm font-medium transition-colors hover:border-trust hover:bg-trust/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring print:hidden"
        data-testid="running-cost-open"
      >
        <WalletIcon />
        {t('open', { amount: money(cost.monthlyMinor) })}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={`${id}-title`}
        className="m-auto w-[min(34rem,calc(100vw-2rem))] rounded-2xl border border-border bg-card-solid p-0 text-foreground backdrop:bg-black/60"
        data-testid="running-cost"
      >
        <div className="flex flex-col gap-5 p-5">
          <h2 id={`${id}-title`} className="text-lg font-semibold">
            {t('title')}
          </h2>

          <div
            aria-live="polite"
            className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1 rounded-xl bg-muted/50 p-4"
          >
            <div>
              <p className="text-sm text-muted-foreground">{t('monthly')}</p>
              <p
                className="text-3xl font-extrabold tabular-nums text-price"
                data-testid="running-cost-total"
              >
                {money(cost.monthlyMinor)}
              </p>
            </div>
            <p className="text-right text-sm tabular-nums text-muted-foreground">
              {t('yearly', { amount: money(cost.monthlyMinor * 12) })}
              <br />
              {t('perKm', { amount: money(cost.perKmMinor, false) })}
            </p>
          </div>

          <ul className="flex flex-col gap-2.5" data-testid="running-cost-rows">
            {cost.rows.map(({ key, monthlyMinor }) => (
              <li key={key} className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
                <span>
                  {key === 'fuel' && car.fuel === 'electric' ? t('charge') : t(`rows.${key}`)}
                </span>
                <span className="font-semibold tabular-nums">{money(monthlyMinor)}</span>
                <span aria-hidden className="col-span-2 h-2 rounded-r-sm bg-muted">
                  <span
                    className="block h-full rounded-r-sm bg-chart transition-[width]"
                    style={{ width: `${(monthlyMinor / largest) * 100}%` }}
                  />
                </span>
              </li>
            ))}
          </ul>

          <div className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <label htmlFor={`${id}-km`} className="font-medium">
                {t('km')}
              </label>
              <span className="font-semibold tabular-nums">{t('kmValue', { km })}</span>
            </div>
            <input
              id={`${id}-km`}
              type="range"
              min={MIN_KM}
              max={MAX_KM}
              step={KM_STEP}
              value={km}
              onChange={(event) => setKm(Number(event.target.value))}
              aria-valuetext={t('kmValue', { km })}
              className="h-6 w-full accent-chart"
              data-testid="running-cost-km"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field
              id={`${id}-use`}
              label={t('use', { unit: unitName })}
              error={ownUse === null ? t('invalid') : undefined}
            >
              <Input
                {...fieldAria(`${id}-use`, ownUse === null, false)}
                inputMode="decimal"
                value={useText}
                onChange={(event) => setUseText(event.target.value)}
                data-testid="running-cost-use"
              />
            </Field>
            <Field
              id={`${id}-unit`}
              label={t('price', { unit: unitName, currency })}
              error={ownUnit === null ? t('invalid') : undefined}
            >
              <Input
                {...fieldAria(`${id}-unit`, ownUnit === null, false)}
                inputMode="decimal"
                value={unitText}
                onChange={(event) => setUnitText(event.target.value)}
                data-testid="running-cost-unit"
              />
            </Field>
          </div>

          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {options.map(({ key, checked, set }) => (
              <label key={key} className="flex min-h-6 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(event) => set(event.target.checked)}
                  className="size-4 accent-chart"
                  data-testid={`running-cost-${key}`}
                />
                {t(key)}
              </label>
            ))}
          </div>

          <p className="text-xs text-muted-foreground">{t('note')}</p>
          <Button variant="outline" onClick={() => dialog.current?.close()}>
            {t('close')}
          </Button>
        </div>
      </dialog>
    </>
  );
}
