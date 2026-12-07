'use client';

import { currencySymbol, formatAmountInput, parseAmountInput } from '@argus/i18n/client';
import { priceRequired, tradeOptionsAllowed, type Currency, type ListingType } from '@argus/types';
import { Card, Field, fieldAria, Input } from '@argus/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { updateListingAction } from '../../server/actions/listings';
import { StepFooter, useStepSave, type StepContext } from './step-nav';

/** Fiyat (markete göre para birimi), pazarlık ve takas. İş ilanında fiyat isteğe bağlı. */
export function PriceStep({
  context,
  type,
  currency,
  priceMinor,
  negotiable,
  swap,
}: {
  readonly context: StepContext;
  readonly type: ListingType;
  readonly currency: Currency;
  readonly priceMinor: number | null;
  readonly negotiable: boolean;
  readonly swap: boolean;
}) {
  const t = useTranslations('web.wizard.price');
  const locale = useLocale() as 'tr' | 'bg' | 'en';
  const step = useStepSave(context);
  const [text, setText] = useState(
    priceMinor === null ? '' : formatAmountInput(priceMinor, currency, locale),
  );
  const [isNegotiable, setNegotiable] = useState(negotiable);
  const [isSwap, setSwap] = useState(swap);
  const [error, setError] = useState<string | undefined>();
  const required = priceRequired(type);
  const trade = tradeOptionsAllowed(type);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = text.trim();
    const amount = trimmed === '' ? null : parseAmountInput(trimmed, currency, locale);
    if (trimmed !== '' && amount === null) {
      setError(t('invalid'));
      return;
    }
    if (required && (amount === null || amount <= 0)) {
      setError(t('required'));
      return;
    }
    setError(undefined);
    step.save(() =>
      updateListingAction(context.listingId, {
        priceMinor: amount,
        ...(trade ? { negotiable: isNegotiable, swap: isSwap } : {}),
      }),
    );
  };

  const fieldError = error ?? step.state.fields?.priceMinor;
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6">
      <Card className="flex flex-col gap-4">
        <Field
          id="price"
          label={required ? t('label') : t('labelOptional')}
          hint={t('hint')}
          error={fieldError}
        >
          <div className="flex items-center gap-2">
            <Input
              {...fieldAria('price', fieldError, true)}
              inputMode="decimal"
              autoComplete="off"
              value={text}
              onChange={(event) => setText(event.target.value)}
              className="max-w-xs"
            />
            <span className="text-sm font-semibold" aria-label={currency}>
              {currencySymbol(currency, locale)}
            </span>
          </div>
        </Field>
        {trade ? (
          <div className="flex flex-col gap-2">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={isNegotiable}
                onChange={(event) => setNegotiable(event.target.checked)}
              />
              {t('negotiable')}
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={isSwap}
                onChange={(event) => setSwap(event.target.checked)}
              />
              {t('swap')}
            </label>
          </div>
        ) : null}
      </Card>
      <StepFooter context={context} pending={step.pending} state={step.state} />
    </form>
  );
}
