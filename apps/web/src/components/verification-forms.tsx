'use client';

import { Field, fieldAria, Input, Select } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { IDLE, type FormState } from '../lib/form-state';
import { LIMITS } from '../lib/limits';
import {
  addBankAccountAction,
  saveBusinessAction,
  submitBusinessAction,
  verifyIdentityAction,
} from '../server/actions/verification';
import { FormAlert, SubmitButton, TextField } from './form-parts';

export function IdentityForm({ nationalIdType }: { readonly nationalIdType: 'TCKN' | 'EGN' }) {
  const t = useTranslations('web.verification.identity');
  const [state, action] = useActionState<FormState, FormData>(verifyIdentityAction, IDLE);
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <FormAlert state={state} />
      </div>
      <TextField
        name="nationalId"
        label={t(`nationalId.${nationalIdType}`)}
        state={state}
        inputMode="numeric"
        autoComplete="off"
        pattern="\d{10,11}"
        maxLength={11}
        required
        className="sm:col-span-2"
      />
      <TextField
        name="firstName"
        label={t('firstName')}
        state={state}
        autoComplete="given-name"
        required
      />
      <TextField
        name="lastName"
        label={t('lastName')}
        state={state}
        autoComplete="family-name"
        required
      />
      <TextField
        name="birthDate"
        type="date"
        label={t('birthDate')}
        state={state}
        autoComplete="bday"
        required
      />
      <div className="sm:col-span-2">
        <SubmitButton>{t('submit')}</SubmitButton>
      </div>
    </form>
  );
}

export function BankAccountForm() {
  const t = useTranslations('web.verification.bank');
  const [state, action] = useActionState<FormState, FormData>(addBankAccountAction, IDLE);
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormAlert state={state} />
      <TextField
        name="iban"
        label={t('iban')}
        state={state}
        autoComplete="off"
        spellCheck={false}
        required
      />
      <TextField name="holderName" label={t('holder')} state={state} autoComplete="name" required />
      <SubmitButton variant="outline" className="self-start">
        {t('add')}
      </SubmitButton>
    </form>
  );
}

export interface BusinessValues {
  readonly taxIdType?: string;
  readonly legalName?: string;
  readonly taxOffice?: string | null;
  readonly vatNumber?: string | null;
  readonly addressLine?: string;
  readonly city?: string;
  readonly district?: string | null;
  readonly postalCode?: string | null;
  readonly invoiceEmail?: string | null;
}

export function BusinessForm({
  types,
  initial,
  disabled,
}: {
  readonly types: readonly string[];
  readonly initial: BusinessValues | null;
  readonly disabled: boolean;
}) {
  const t = useTranslations('web.verification.business');
  const [state, action] = useActionState<FormState, FormData>(saveBusinessAction, IDLE);
  const v = (name: keyof BusinessValues) => initial?.[name] ?? undefined;
  const typeError = state.fields?.taxIdType;
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <FormAlert state={state} />
      </div>
      <fieldset disabled={disabled} className="contents">
        <Field id="field-taxIdType" label={t('taxIdType')} error={typeError}>
          <Select
            name="taxIdType"
            defaultValue={state.values?.taxIdType ?? v('taxIdType') ?? types[0]}
            {...fieldAria('field-taxIdType', typeError)}
          >
            {types.map((type) => (
              <option key={type} value={type}>
                {t(`types.${type}`)}
              </option>
            ))}
          </Select>
        </Field>
        <TextField name="taxId" label={t('taxId')} state={state} inputMode="numeric" required />
        <TextField
          name="legalName"
          label={t('legalName')}
          state={state}
          defaultValue={v('legalName')}
          autoComplete="organization"
          required
          className="sm:col-span-2"
        />
        <TextField
          name="taxOffice"
          label={t('taxOffice')}
          state={state}
          defaultValue={v('taxOffice')}
        />
        <TextField
          name="vatNumber"
          label={t('vatNumber')}
          state={state}
          defaultValue={v('vatNumber')}
        />
        <TextField
          name="addressLine"
          label={t('address')}
          state={state}
          defaultValue={v('addressLine')}
          autoComplete="street-address"
          required
          className="sm:col-span-2"
        />
        <TextField name="city" label={t('city')} state={state} defaultValue={v('city')} required />
        <TextField
          name="district"
          label={t('district')}
          state={state}
          defaultValue={v('district')}
        />
        <TextField
          name="postalCode"
          label={t('postalCode')}
          state={state}
          defaultValue={v('postalCode')}
          autoComplete="postal-code"
        />
        <TextField
          name="invoiceEmail"
          type="email"
          label={t('invoiceEmail')}
          state={state}
          defaultValue={v('invoiceEmail')}
        />
        <div className="sm:col-span-2">
          <SubmitButton variant="outline">{t('save')}</SubmitButton>
        </div>
      </fieldset>
    </form>
  );
}

export function BusinessDocumentForm() {
  const t = useTranslations('web.verification.business');
  const [state, action] = useActionState<FormState, FormData>(submitBusinessAction, IDLE);
  const error = state.fields?.document;
  const hint = t('documentHint', { megabytes: LIMITS.documentMegabytes });
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormAlert state={state} />
      <Field id="field-document" label={t('document')} hint={hint} error={error}>
        <Input
          type="file"
          name="document"
          accept={LIMITS.documentTypes}
          required
          className="h-auto py-2"
          {...fieldAria('field-document', error, hint)}
        />
      </Field>
      <SubmitButton className="self-start">{t('submit')}</SubmitButton>
    </form>
  );
}
