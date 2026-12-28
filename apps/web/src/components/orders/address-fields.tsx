'use client';

import { Field, fieldAria, Input, Select } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState, useTransition, type InputHTMLAttributes } from 'react';
import type { FormState } from '@argus/bff';
import type { PlaceView } from '../../lib/listing-api';
import { placeChildrenAction } from '../../server/actions/listings';

/** Adres formu parçaları: ödeme sayfası (teslim adresi) ve uyuşmazlık kabulü (iade adresi). */

export function TextInput({
  name,
  label,
  hint,
  state,
  ...props
}: {
  readonly name: string;
  readonly label: string;
  readonly hint?: string;
  readonly state: FormState;
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'name'>) {
  const id = name.replace('.', '-');
  const error = state.fields?.[name];
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <Input
        name={name}
        defaultValue={state.values?.[name]}
        maxLength={250}
        {...fieldAria(id, error, hint)}
        {...props}
      />
    </Field>
  );
}

/** Düzenlenen adresin yeri: seçili il, seçili ilçe ve ilin ilçeleri. */
export interface InitialPlace {
  readonly regionId: string;
  readonly placeId: string;
  readonly children: readonly PlaceView[];
}

/** İl → ilçe (TR) veya област → град (BG). Gönderilen değer en alt seçili yer. */
export function PlacePicker({
  regions,
  state,
  initial,
}: {
  readonly regions: readonly PlaceView[];
  readonly state: FormState;
  readonly initial?: InitialPlace;
}) {
  const t = useTranslations('web.orders');
  const [region, setRegion] = useState(initial?.regionId ?? '');
  const [children, setChildren] = useState<readonly PlaceView[]>(initial?.children ?? []);
  const [place, setPlace] = useState(
    initial && initial.placeId !== initial.regionId ? initial.placeId : '',
  );
  const [loading, startLoad] = useTransition();
  const error = state.fields?.['address.placeId'];

  const pickRegion = (id: string) => {
    setRegion(id);
    setPlace('');
    setChildren([]);
    if (!id) return;
    startLoad(async () => setChildren(await placeChildrenAction(id)));
  };

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="address.placeId" value={place || region} />
      <Field id="address-region" label={t('checkout.region')} error={error}>
        <Select
          value={region}
          onChange={(e) => pickRegion(e.target.value)}
          required
          {...fieldAria('address-region', error)}
          data-testid="address-region"
        >
          <option value="">{t('checkout.choose')}</option>
          {regions.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field id="address-place" label={t('checkout.place')}>
        <Select
          value={place}
          onChange={(e) => setPlace(e.target.value)}
          disabled={loading || children.length === 0}
          required={children.length > 0}
          data-testid="address-place"
        >
          <option value="">{t('checkout.choose')}</option>
          {children.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </Field>
    </div>
  );
}
