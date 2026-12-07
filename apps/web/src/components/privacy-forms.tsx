'use client';

import { Button } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { IDLE, type FormState } from '../lib/form-state';
import { deleteAccountAction, requestExportAction } from '../server/actions/privacy';
import { Checkbox } from './auth-forms';
import { FormAlert, SubmitButton, TextField } from './form-parts';

export function ExportButton() {
  const t = useTranslations('web.privacy');
  const [state, action] = useActionState<FormState>(requestExportAction, IDLE);
  return (
    <form action={action} className="flex flex-col gap-3">
      <FormAlert state={state} />
      {state.status === 'success' ? null : (
        <SubmitButton variant="outline" className="self-start">
          {t('exportRequest')}
        </SubmitButton>
      )}
    </form>
  );
}

export function DeleteAccountForm({ twoFactor }: { readonly twoFactor: boolean }) {
  const t = useTranslations('web.privacy');
  const [state, action] = useActionState<FormState, FormData>(deleteAccountAction, IDLE);
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormAlert state={state} />
      <TextField
        name="password"
        type="password"
        label={t('password')}
        state={state}
        autoComplete="current-password"
        required
      />
      {twoFactor ? (
        <TextField
          name="code"
          label={t('code')}
          state={state}
          autoComplete="one-time-code"
          required
        />
      ) : null}
      <Checkbox name="confirm" label={t('confirm')} error={state.fields?.confirm} required />
      <Button type="submit" variant="danger" className="self-start">
        {t('deleteSubmit')}
      </Button>
    </form>
  );
}
