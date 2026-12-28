'use client';

import type { FormState } from '@argus/bff';
import type { Carrier } from '@argus/config';
import { Card, Field, fieldAria, Select } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import type { PlaceView } from '../../lib/listing-api';
import type { QuoteResult } from '../../lib/orders';
import {
  addressFields,
  addressLine,
  usableAddresses,
  type AddressBookView,
} from '../../lib/addresses';
import { PlacePicker, TextInput, type InitialPlace } from './address-fields';

interface AddressFieldsProps {
  readonly state: FormState;
  /** Adres modelinin üst düzeyi (TR il, BG област). */
  readonly regions: readonly PlaceView[];
  /** Ofis teslimi yapan firmalar; boşsa yalnızca adres. */
  readonly pointCarriers: readonly Carrier[];
  readonly postalCode: QuoteResult['postalCode'];
  /** Düzenlenen adresin yeri (adres defteri). */
  readonly initialPlace?: InitialPlace;
}

/**
 * Adres alanları: adres veya (market ayarında açıksa) kargo ofisi. Alan adları `address.*`; ödeme
 * sayfaları ve adres defteri aynı alanları kullanır.
 */
export function AddressFields({
  state,
  regions,
  pointCarriers,
  postalCode,
  initialPlace,
}: AddressFieldsProps) {
  const t = useTranslations('web.orders');
  const values = state.values ?? {};
  const [kind, setKind] = useState<'ADDRESS' | 'POINT'>(
    values['address.kind'] === 'POINT' ? 'POINT' : 'ADDRESS',
  );
  const points = pointCarriers.length > 0;
  return (
    <>
      <input type="hidden" name="address.kind" value={points ? kind : 'ADDRESS'} />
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
          <PlacePicker
            regions={regions}
            state={state}
            {...(initialPlace ? { initial: initialPlace } : {})}
          />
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
    </>
  );
}

/** "Yeni adres" seçimi. */
const NEW = 'new';

/**
 * Teslimat kartı: kayıtlı adresler arasından tek dokunuşla seçim veya yeni adres (ADR-0126). Tek
 * ürünlü ödeme ve sepet ödemesi aynı kartı kullanır. Kayıtlı adres de formun kendi alanlarıyla
 * gider; sipariş adresin kopyasını taşır.
 */
export function AddressCard({
  book,
  hint,
  ...fields
}: AddressFieldsProps & {
  readonly book: AddressBookView;
  readonly hint?: string;
}) {
  const t = useTranslations('web.orders');
  const saved = usableAddresses(book.items, fields.pointCarriers);
  const [picked, setPicked] = useState<string>(saved[0]?.id ?? NEW);
  // Teslim şekli değişince seçili ofis adresi kullanılamayabilir.
  const chosen = saved.find((item) => item.id === picked);
  const choice = 'has-checked:border-primary has-checked:ring-1 has-checked:ring-primary';
  return (
    <Card className="flex flex-col gap-3" data-testid="checkout-address">
      <h2 className="font-semibold">{t('checkout.address')}</h2>
      {hint ? <p className="text-sm text-muted-foreground">{hint}</p> : null}
      {saved.length > 0 ? (
        <div
          className="grid gap-2 sm:grid-cols-2"
          role="radiogroup"
          aria-label={t('checkout.savedAddresses')}
          data-testid="saved-addresses"
        >
          {saved.map((item) => (
            <label
              key={item.id}
              className={`flex cursor-pointer items-start gap-2.5 rounded-xl border border-border p-3 text-sm transition-colors hover:border-foreground/40 ${choice}`}
            >
              <input
                type="radio"
                name="savedAddress"
                value={item.id}
                checked={chosen?.id === item.id}
                onChange={() => setPicked(item.id)}
                className="mt-1"
              />
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="font-semibold">{item.label ?? item.address.fullName}</span>
                <span className="line-clamp-2 text-muted-foreground">
                  {addressLine(
                    item,
                    item.address.carrier ? t(`carriers.${item.address.carrier}`) : undefined,
                  )}
                </span>
                <span className="text-xs text-muted-foreground">
                  {item.address.fullName} · {item.address.phone}
                </span>
              </span>
            </label>
          ))}
          <label
            className={`flex min-h-16 cursor-pointer items-center gap-2.5 rounded-xl border border-dashed border-border p-3 text-sm font-semibold transition-colors hover:border-foreground/40 ${choice}`}
          >
            <input
              type="radio"
              name="savedAddress"
              value={NEW}
              checked={!chosen}
              onChange={() => setPicked(NEW)}
              data-testid="address-new"
            />
            {t('checkout.newAddress')}
          </label>
        </div>
      ) : null}
      {chosen ? (
        Object.entries(addressFields(chosen.address)).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))
      ) : (
        <>
          <AddressFields {...fields} />
          {book.items.length < book.max ? (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="saveAddress"
                value="1"
                defaultChecked={fields.state.values?.saveAddress === '1'}
                data-testid="address-remember"
              />
              {t('checkout.saveAddress')}
            </label>
          ) : null}
        </>
      )}
    </Card>
  );
}
