'use client';

import { IDLE, type FormState } from '@argus/bff';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { cancelInvoiceAction, runInvoicesAction } from '../../server/actions/invoices';
import { FormAlert, initial, SubmitButton, TextareaField, TextField } from '../form-parts';

/** Dönemi elle çalıştırma (ADR-0055): ay seçilir, faturası olan satıcı atlanır. */
export function RunInvoicesForm({
  market,
  defaultPeriod,
}: {
  readonly market: string;
  readonly defaultPeriod: string;
}) {
  const t = useTranslations('admin.invoices.run');
  const [state, action] = useActionState<FormState, FormData>(
    runInvoicesAction.bind(null, market),
    IDLE,
  );
  return (
    <form action={action} className="flex flex-col gap-3" noValidate data-testid="invoice-run">
      <FormAlert state={state} />
      <div className="flex flex-wrap items-end gap-3">
        <TextField
          name="period"
          type="month"
          label={t('period')}
          hint={t('hint')}
          state={state}
          defaultValue={initial(state, 'period', defaultPeriod)}
          className="w-56"
        />
        <div>
          <SubmitButton>{t('submit')}</SubmitButton>
        </div>
      </div>
    </form>
  );
}

/** İptal: gerekçe zorunlu, numara boşa düşmez. */
export function CancelInvoiceForm({
  market,
  id,
}: {
  readonly market: string;
  readonly id: string;
}) {
  const t = useTranslations('admin.invoices.cancel');
  const [state, action] = useActionState<FormState, FormData>(
    cancelInvoiceAction.bind(null, market, id),
    IDLE,
  );
  return (
    <form action={action} className="flex flex-col gap-3" noValidate data-testid="invoice-cancel">
      <FormAlert state={state} />
      <TextareaField
        name="note"
        label={t('note')}
        state={state}
        rows={2}
        defaultValue={initial(state, 'note')}
      />
      <div>
        <SubmitButton variant="outline">{t('submit')}</SubmitButton>
      </div>
    </form>
  );
}
