'use client';

import { IDLE, type FormState } from '@argus/bff';
import type { Carrier } from '@argus/config';
import { Alert, Badge, Button } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState, useState, useTransition } from 'react';
import {
  addressFields,
  addressLine,
  type AddressBookView,
  type SavedAddress,
} from '../../lib/addresses';
import type { PlaceView } from '../../lib/listing-api';
import type { QuoteResult } from '../../lib/orders';
import {
  defaultAddressAction,
  deleteAddressAction,
  saveAddressAction,
} from '../../server/actions/addresses';
import { placeChildrenAction } from '../../server/actions/listings';
import { FormAlert, SubmitButton, TextField } from '../form-parts';
import { AddressFields } from './address-card';

interface FieldOptions {
  readonly regions: readonly PlaceView[];
  readonly pointCarriers: readonly Carrier[];
  readonly postalCode: QuoteResult['postalCode'];
}

/** Açık form: yeni adres ya da düzenlenen adres ve ilinin ilçeleri. */
type Editing = { readonly item: SavedAddress | null; readonly places: readonly PlaceView[] } | null;

export function AddressBook({
  book,
  ...options
}: { readonly book: AddressBookView } & FieldOptions) {
  const t = useTranslations('web.addresses');
  const tOrders = useTranslations('web.orders');
  const [editing, setEditing] = useState<Editing>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const run = (task: () => Promise<FormState>) =>
    start(async () => {
      const result = await task();
      setError(result.status === 'error' ? (result.message ?? null) : null);
    });
  // İlçeler formdan önce yüklenir: kayıtlı ilçe seçili açılır.
  const edit = (item: SavedAddress) =>
    start(async () => {
      const places = item.regionId ? await placeChildrenAction(item.regionId) : [];
      setEditing({ item, places });
    });

  if (editing) {
    return (
      <AddressForm
        {...options}
        item={editing.item}
        places={editing.places}
        canDefault={book.items.length > 0 && !editing.item?.isDefault}
        onClose={() => setEditing(null)}
      />
    );
  }
  const full = book.max > 0 && book.items.length >= book.max;
  return (
    <div className="flex flex-col gap-4">
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {book.items.length === 0 ? (
        <p
          className="rounded-xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground"
          data-testid="no-addresses"
        >
          {t('empty')}
        </p>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2" data-testid="address-book">
          {book.items.map((item) => (
            <li
              key={item.id}
              className="flex flex-col gap-3 rounded-xl border border-border p-4"
              data-testid="address-item"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  {item.label ?? item.address.fullName}
                  {item.isDefault ? <Badge tone="trust">{t('default')}</Badge> : null}
                </p>
                <p>
                  {addressLine(
                    item,
                    item.address.carrier ? tOrders(`carriers.${item.address.carrier}`) : undefined,
                  )}
                </p>
                <p className="text-muted-foreground">
                  {item.address.fullName} · {item.address.phone}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={pending}
                  onClick={() => edit(item)}
                  data-testid="address-edit"
                >
                  {t('edit')}
                </Button>
                {item.isDefault ? null : (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={pending}
                    onClick={() => run(() => defaultAddressAction(item.id))}
                    data-testid="address-default"
                  >
                    {t('makeDefault')}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={pending}
                  onClick={() => {
                    if (window.confirm(t('confirmDelete'))) run(() => deleteAddressAction(item.id));
                  }}
                  data-testid="address-delete"
                >
                  {t('delete')}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {full ? (
        <p className="text-sm text-muted-foreground">{t('full', { max: book.max })}</p>
      ) : (
        <Button
          type="button"
          className="self-start"
          disabled={pending}
          onClick={() => setEditing({ item: null, places: [] })}
          data-testid="address-add"
        >
          {t('add')}
        </Button>
      )}
    </div>
  );
}

function AddressForm({
  item,
  places,
  canDefault,
  onClose,
  regions,
  pointCarriers,
  postalCode,
}: {
  readonly item: SavedAddress | null;
  readonly places: readonly PlaceView[];
  /** İlk adres zaten varsayılan olur; varsayılan adreste kutu gösterilmez. */
  readonly canDefault: boolean;
  readonly onClose: () => void;
} & FieldOptions) {
  const t = useTranslations('web.addresses');
  const [state, action] = useActionState(async (_: FormState, form: FormData) => {
    const result = await saveAddressAction(item?.id ?? null, form);
    if (result.status === 'success') onClose();
    return result;
  }, IDLE as FormState);
  // İlk açılışta kayıtlı değerler, hatadan sonra yazılanlar.
  const shown: FormState =
    state.values || !item
      ? state
      : { ...state, values: { ...addressFields(item.address), label: item.label ?? '' } };
  return (
    <form action={action} className="flex max-w-2xl flex-col gap-3" data-testid="address-form">
      <h3 className="font-semibold">{item ? t('editTitle') : t('addTitle')}</h3>
      <TextField
        name="label"
        label={t('label')}
        hint={t('labelHint')}
        state={shown}
        maxLength={40}
      />
      <AddressFields
        state={shown}
        regions={regions}
        pointCarriers={pointCarriers}
        postalCode={postalCode}
        {...(item?.regionId && item.address.placeId
          ? {
              initialPlace: {
                regionId: item.regionId,
                placeId: item.address.placeId,
                children: places,
              },
            }
          : {})}
      />
      {canDefault ? (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="isDefault"
            value="1"
            defaultChecked={shown.values?.isDefault === '1'}
          />
          {t('useAsDefault')}
        </label>
      ) : null}
      <FormAlert state={state} />
      <div className="flex flex-wrap gap-2">
        <SubmitButton data-testid="address-save">{t('save')}</SubmitButton>
        <Button type="button" variant="outline" onClick={onClose}>
          {t('cancel')}
        </Button>
      </div>
    </form>
  );
}
