'use client';

import {
  allowedDelivery,
  deliveryRequired,
  safePaymentAllowed,
  type DeliveryOption,
  type ListingType,
} from '@argus/types';
import { Card } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { updateListingAction } from '../../server/actions/listings';
import { StepFooter, useStepSave, type StepContext } from './step-nav';

/** Teslimat seçenekleri (ilan tipine göre) ve Güvenli Öde tercihi. */
export function DeliveryStep({
  context,
  type,
  delivery,
  safePayment,
}: {
  readonly context: StepContext;
  readonly type: ListingType;
  readonly delivery: readonly DeliveryOption[];
  readonly safePayment: boolean;
}) {
  const t = useTranslations('web.wizard.delivery');
  const tDelivery = useTranslations('listing.delivery');
  const step = useStepSave(context);
  const options = allowedDelivery(type);
  // Dijital üründe tek seçenek var; işaretli gelir.
  const [chosen, setChosen] = useState<readonly DeliveryOption[]>(() => {
    const kept = delivery.filter((d) => options.includes(d));
    return options.length === 1 ? options : kept;
  });
  const [safe, setSafe] = useState(safePayment && safePaymentAllowed(type));
  const [error, setError] = useState<string | undefined>();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (deliveryRequired(type) && chosen.length === 0) {
      setError(t('required'));
      return;
    }
    setError(undefined);
    step.save(() =>
      updateListingAction(context.listingId, { delivery: chosen, safePayment: safe }),
    );
  };

  const fieldError = error ?? step.state.fields?.delivery;
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6">
      <Card className="flex flex-col gap-3">
        <fieldset className="flex flex-col gap-2" aria-describedby="delivery-hint">
          <legend className="text-lg font-semibold">{t('title')}</legend>
          <p id="delivery-hint" className="text-sm text-muted-foreground">
            {t(`hint.${type === 'DIGITAL' ? 'digital' : 'physical'}`)}
          </p>
          {options.map((option) => (
            <label key={option} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={chosen.includes(option)}
                disabled={options.length === 1}
                onChange={(event) =>
                  setChosen(
                    event.target.checked ? [...chosen, option] : chosen.filter((d) => d !== option),
                  )
                }
              />
              {tDelivery(option)}
            </label>
          ))}
          {fieldError ? (
            <p role="alert" className="text-xs font-medium text-danger">
              {fieldError}
            </p>
          ) : null}
        </fieldset>
      </Card>
      {safePaymentAllowed(type) ? (
        <Card className="flex flex-col gap-3 border-trust/40">
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              className="mt-1"
              checked={safe}
              onChange={(event) => setSafe(event.target.checked)}
              data-testid="safe-payment"
            />
            <span className="flex flex-col gap-1">
              <span className="font-semibold text-trust">{t('safeTitle')}</span>
              <span className="text-sm text-muted-foreground">{t('safeBody')}</span>
            </span>
          </label>
        </Card>
      ) : null}
      <StepFooter context={context} pending={step.pending} state={step.state} />
    </form>
  );
}
