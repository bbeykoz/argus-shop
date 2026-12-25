'use client';

import type { FormState } from '@argus/bff';
import type { Carrier } from '@argus/config';
import { Card, Field, fieldAria, Select } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import type { PlaceView } from '../../lib/listing-api';
import type { QuoteResult } from '../../lib/orders';
import { PlacePicker, TextInput } from './address-fields';

/**
 * Teslim adresi kartı: adres veya (market ayarında açıksa) kargo ofisi. Tek ürünlü ödeme ve sepet
 * ödemesi aynı kartı kullanır; alan adları `address.*`.
 */
export function AddressCard({
  state,
  regions,
  pointCarriers,
  postalCode,
  hint,
}: {
  readonly state: FormState;
  /** Adres modelinin üst düzeyi (TR il, BG област). */
  readonly regions: readonly PlaceView[];
  /** Ofis teslimi yapan firmalar; boşsa yalnızca adres. */
  readonly pointCarriers: readonly Carrier[];
  readonly postalCode: QuoteResult['postalCode'];
  readonly hint?: string;
}) {
  const t = useTranslations('web.orders');
  const values = state.values ?? {};
  const [kind, setKind] = useState<'ADDRESS' | 'POINT'>(
    values['address.kind'] === 'POINT' ? 'POINT' : 'ADDRESS',
  );
  const points = pointCarriers.length > 0;
  return (
    <Card className="flex flex-col gap-3" data-testid="checkout-address">
      <input type="hidden" name="address.kind" value={points ? kind : 'ADDRESS'} />
      <h2 className="font-semibold">{t('checkout.address')}</h2>
      {hint ? <p className="text-sm text-muted-foreground">{hint}</p> : null}
      {points ? (
        <div className="flex gap-4 text-sm" role="radiogroup">
          {(['ADDRESS', 'POINT'] as const).map((option) => (
            <label key={option} className="flex items-center gap-2">
              <input
                type="radio"
                name="addressKindChoice"
                checked={kind === option}
                onChange={() => setKind(option)}
                data-testid={`address-kind-${option}`}
              />
              {t(`checkout.kind.${option}`)}
            </label>
          ))}
        </div>
      ) : null}
      <TextInput name="address.fullName" label={t('checkout.fullName')} state={state} required />
      <TextInput
        name="address.phone"
        label={t('checkout.phone')}
        state={state}
        type="tel"
        autoComplete="tel"
        required
      />
      {kind === 'POINT' && points ? (
        <>
          <Field
            id="address-carrier"
            label={t('checkout.carrier')}
            error={state.fields?.['address.carrier']}
          >
            <Select
              name="address.carrier"
              defaultValue={values['address.carrier'] ?? pointCarriers[0]}
              {...fieldAria('address-carrier', state.fields?.['address.carrier'])}
            >
              {pointCarriers.map((carrier) => (
                <option key={carrier} value={carrier}>
                  {t(`carriers.${carrier}`)}
                </option>
              ))}
            </Select>
          </Field>
          <TextInput
            name="address.pointCode"
            label={t('checkout.pointCode')}
            hint={t('checkout.pointCodeHint')}
            state={state}
            required
          />
        </>
      ) : (
        <>
          <PlacePicker regions={regions} state={state} />
          <TextInput name="address.neighborhood" label={t('checkout.neighborhood')} state={state} />
          <TextInput
            name="address.line"
            label={t('checkout.line')}
            state={state}
            autoComplete="street-address"
            required
          />
          <TextInput
            name="address.postalCode"
            label={t('checkout.postalCode')}
            state={state}
            inputMode="numeric"
            autoComplete="postal-code"
            pattern={postalCode.pattern}
            required={postalCode.required}
          />
        </>
      )}
    </Card>
  );
}
