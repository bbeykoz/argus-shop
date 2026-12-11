'use client';

import { IDLE, type FormState } from '@argus/bff';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { cancelSubscriptionAction, extendSubscriptionAction } from '../../server/actions/stores';
import { FormAlert, initial, SubmitButton, TextareaField, TextField } from '../form-parts';

/** Gerekçeli uzatma (ADR-0057): biten abonelik şimdiden, etkin olan bitişinden uzar. */
export function ExtendSubscriptionForm({
  market,
  id,
}: {
  readonly market: string;
  readonly id: string;
}) {
  const t = useTranslations('admin.stores.extend');
  const [state, action] = useActionState<FormState, FormData>(
    extendSubscriptionAction.bind(null, market, id),
    IDLE,
  );
  return (
    <form action={action} className="flex flex-col gap-3" noValidate data-testid="store-extend">
      <FormAlert state={state} />
      <TextField
        name="days"
        type="number"
        label={t('days')}
        state={state}
        defaultValue={initial(state, 'days', '7')}
        className="w-32"
      />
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

/** İptal: süre hemen biter, otomatik yenileme kapanır, iade yok. */
export function CancelSubscriptionForm({
  market,
  id,
}: {
  readonly market: string;
  readonly id: string;
}) {
  const t = useTranslations('admin.stores.cancel');
  const [state, action] = useActionState<FormState, FormData>(
    cancelSubscriptionAction.bind(null, market, id),
    IDLE,
  );
  return (
    <form action={action} className="flex flex-col gap-3" noValidate data-testid="store-cancel">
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
