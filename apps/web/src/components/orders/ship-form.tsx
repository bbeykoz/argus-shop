'use client';

import type { Carrier } from '@argus/config';
import { Card, Field, fieldAria, Input, Select } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState, useState } from 'react';
import { IDLE, type FormState } from '@argus/bff';
import { shipOrderAction } from '../../server/actions/orders';
import { FormAlert, SubmitButton } from '../form-parts';

/**
 * Satıcı kargolar: platformun anlaşmalı gönderi kodu (önerilen; kapıda ödemede zorunlu, çünkü
 * kurye tahsil edeceği tutarı bilmeli) veya kendi gönderisinin takip numarası.
 */
export function ShipForm({
  orderId,
  carriers,
  platformOnly,
}: {
  readonly orderId: string;
  readonly carriers: readonly Carrier[];
  readonly platformOnly: boolean;
}) {
  const t = useTranslations('web.orders');
  const [state, action] = useActionState(shipOrderAction.bind(null, orderId), IDLE as FormState);
  const [mode, setMode] = useState<'PLATFORM' | 'MANUAL'>(
    state.values?.mode === 'MANUAL' && !platformOnly ? 'MANUAL' : 'PLATFORM',
  );
  const trackingError = state.fields?.trackingNumber;
  return (
    <Card className="flex flex-col gap-3" data-testid="ship-form">
      <h2 className="font-semibold">{t('ship.title')}</h2>
      <form action={action} className="flex flex-col gap-3">
        <input type="hidden" name="mode" value={mode} />
        {!platformOnly ? (
          <div className="flex flex-col gap-2 text-sm" role="radiogroup">
            {(['PLATFORM', 'MANUAL'] as const).map((option) => (
              <label key={option} className="flex items-start gap-2">
                <input
                  type="radio"
                  name="modeChoice"
                  checked={mode === option}
                  onChange={() => setMode(option)}
                  className="mt-1"
                  data-testid={`ship-mode-${option}`}
                />
                <span className="flex flex-col">
                  <span className="font-medium">{t(`ship.mode.${option}`)}</span>
                  <span className="text-muted-foreground">{t(`ship.modeHint.${option}`)}</span>
                </span>
              </label>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{t('ship.codPlatformOnly')}</p>
        )}
        <Field id="ship-carrier" label={t('checkout.carrier')} error={state.fields?.carrier}>
          <Select
            name="carrier"
            defaultValue={state.values?.carrier ?? carriers[0]}
            {...fieldAria('ship-carrier', state.fields?.carrier)}
          >
            {carriers.map((carrier) => (
              <option key={carrier} value={carrier}>
                {t(`carriers.${carrier}`)}
              </option>
            ))}
          </Select>
        </Field>
        {mode === 'MANUAL' ? (
          <Field id="ship-tracking" label={t('ship.trackingNumber')} error={trackingError}>
            <Input
              name="trackingNumber"
              defaultValue={state.values?.trackingNumber}
              pattern="[A-Za-z0-9\-]{6,40}"
              required
              {...fieldAria('ship-tracking', trackingError)}
            />
          </Field>
        ) : null}
        <FormAlert state={state} />
        <SubmitButton data-testid="ship-submit">
          {mode === 'MANUAL' ? t('ship.submitManual') : t('ship.submitPlatform')}
        </SubmitButton>
      </form>
    </Card>
  );
}
