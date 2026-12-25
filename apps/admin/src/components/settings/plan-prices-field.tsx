'use client';

import type { StorePlan } from '@argus/config';
import { currencySymbol, formatAmountInput, formatMoney, parseAmountInput } from '@argus/i18n';
import type { Currency, Locale } from '@argus/types';
import { Badge, cn, Input } from '@argus/ui';
import { useLocale, useTranslations } from 'next-intl';
import { perMonth, savingPercent, withPlan, withPrice } from '../../lib/plan-prices';

/** Şemadaki üst sınırlar (`storePlanSchema`). */
const FIELD_MAX = { monthlyCreditMinor: Number.MAX_SAFE_INTEGER, seats: 50 } as const;
const SIZE_FIELDS = ['monthlyCreditMinor', 'seats'] as const;

/**
 * Mağaza paketleri (giydirme d5): her paket bir satır, her dönem bir fiyat alanı. Fiyat TL veya €
 * olarak yazılır; altında aylık karşılığı ve aylık pakete göre kazancı görünür.
 */
export function PlanPricesField({
  path,
  plans,
  defaults,
  currency,
  drafts,
  errors,
  onChange,
  onDraft,
}: {
  readonly path: string;
  readonly plans: readonly StorePlan[];
  readonly defaults: readonly StorePlan[];
  readonly currency: Currency;
  readonly drafts: Readonly<Record<string, string>>;
  readonly errors: Readonly<Record<string, string>>;
  readonly onChange: (plans: readonly StorePlan[]) => void;
  /** Yazılmakta olan metin; `error` varsa kayıt kapalıdır. */
  readonly onDraft: (key: string, text: string | undefined, error: string | undefined) => void;
}) {
  const t = useTranslations('admin.settings.plans');
  const tPlans = useTranslations('listing.stores.plans');
  const locale = useLocale() as Locale;
  const money = (amountMinor: number) => formatMoney({ amountMinor, currency }, locale);
  const symbol = currencySymbol(currency, locale);

  const sizeField = (plan: StorePlan, field: keyof typeof FIELD_MAX) => {
    const max = FIELD_MAX[field];
    const key = `${path}.${plan.code}.${field}`;
    const isMoney = field === 'monthlyCreditMinor';
    const shown = isMoney ? formatAmountInput(plan[field], currency, locale) : String(plan[field]);
    return (
      <label key={field} className="flex flex-col gap-1 text-xs text-muted-foreground">
        {t(field, { symbol })}
        <Input
          inputMode={isMoney ? 'decimal' : 'numeric'}
          className="h-9 w-28 text-foreground"
          value={drafts[key] ?? shown}
          aria-invalid={errors[key] ? true : undefined}
          onChange={(event) => {
            const text = event.target.value;
            const value = isMoney
              ? parseAmountInput(text, currency, locale)
              : /^\d{1,3}$/.test(text.trim())
                ? Number(text)
                : null;
            const ok = value !== null && value <= max;
            onDraft(key, text, ok ? undefined : t('invalid'));
            if (ok) onChange(withPlan(plans, plan.code, { [field]: value }));
          }}
          onBlur={() => (errors[key] ? undefined : onDraft(key, undefined, undefined))}
          data-testid={`plan-${plan.code}-${field}`}
        />
        {errors[key] ? <span className="text-danger">{errors[key]}</span> : null}
      </label>
    );
  };

  return (
    <div className="flex flex-col gap-3" data-testid={`setting-${path}`}>
      <p className="text-sm text-muted-foreground">{t('hint')}</p>
      {plans.map((plan) => {
        const original = defaults.find((p) => p.code === plan.code);
        return (
          <section
            key={plan.code}
            className={cn(
              'flex flex-col gap-3 rounded-lg border border-border p-4 transition-colors',
              plan.onSale ? 'bg-card-solid' : 'bg-muted/60',
            )}
            aria-label={tPlans(`${plan.code}.name` as never)}
            data-testid={`plan-${plan.code}`}
          >
            <header className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 font-semibold">
                {tPlans(`${plan.code}.name` as never)}
                {plan.onSale ? null : <Badge tone="neutral">{t('offSale')}</Badge>}
              </h3>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={plan.onSale}
                  onChange={(event) =>
                    onChange(withPlan(plans, plan.code, { onSale: event.target.checked }))
                  }
                  data-testid={`plan-${plan.code}-onSale`}
                />
                {t('onSale')}
              </label>
            </header>
            <p className="text-sm text-muted-foreground">
              {tPlans(`${plan.code}.description` as never)}
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              {plan.periods.map((period) => {
                const key = `${path}.${plan.code}.periods.${period.months}`;
                const id = key.replaceAll('.', '-');
                const saving = savingPercent(plan, period);
                const before = original?.periods.find((p) => p.months === period.months);
                const error = errors[key];
                return (
                  <div key={period.months} className="flex flex-col gap-1">
                    <label htmlFor={id} className="text-sm font-medium">
                      {t('period', { months: period.months })}
                    </label>
                    <div className="relative">
                      <Input
                        id={id}
                        inputMode="decimal"
                        className="pr-9 text-lg font-semibold tabular-nums"
                        value={
                          drafts[key] ?? formatAmountInput(period.priceMinor, currency, locale)
                        }
                        aria-invalid={error ? true : undefined}
                        aria-describedby={`${id}-note`}
                        onChange={(event) => {
                          const text = event.target.value;
                          const price = parseAmountInput(text, currency, locale);
                          const ok = price !== null && price > 0;
                          onDraft(key, text, ok ? undefined : t('invalid'));
                          if (ok) onChange(withPrice(plans, plan.code, period.months, price));
                        }}
                        onBlur={() => (error ? undefined : onDraft(key, undefined, undefined))}
                        data-testid={`plan-${plan.code}-${period.months}`}
                      />
                      <span
                        className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-muted-foreground"
                        aria-hidden
                      >
                        {symbol}
                      </span>
                    </div>
                    <p id={`${id}-note`} className="text-xs text-muted-foreground">
                      {error ? (
                        <span className="text-danger" role="alert">
                          {error}
                        </span>
                      ) : (
                        <>
                          {period.months > 1
                            ? t('perMonth', { amount: money(perMonth(period)) })
                            : null}
                          {saving === null ? null : saving >= 0 ? (
                            <span className="ml-1 font-semibold text-trust">
                              {t('saving', { percent: saving })}
                            </span>
                          ) : (
                            <span className="ml-1 font-semibold text-danger">
                              {t('pricier', { percent: -saving })}
                            </span>
                          )}
                          {before && before.priceMinor !== period.priceMinor ? (
                            <span className="block">
                              {t('fileValue', { amount: money(before.priceMinor) })}
                            </span>
                          ) : null}
                        </>
                      )}
                    </p>
                  </div>
                );
              })}
            </div>
            <div className="flex flex-wrap gap-4 border-t border-border pt-3">
              {SIZE_FIELDS.map((field) => sizeField(plan, field))}
              {Object.entries(plan.quotas).map(([root, quota]) => (
                <label key={root} className="flex flex-col gap-1 text-xs text-muted-foreground">
                  {t('quota')}
                  <Input
                    type="number"
                    min={0}
                    max={100_000}
                    step={1}
                    className="h-9 w-28 text-foreground"
                    value={quota}
                    onChange={(event) =>
                      onChange(
                        withPlan(plans, plan.code, {
                          quotas: {
                            ...plan.quotas,
                            [root]: Math.max(0, Math.trunc(event.target.valueAsNumber || 0)),
                          },
                        }),
                      )
                    }
                    data-testid={`plan-${plan.code}-quota`}
                  />
                </label>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
