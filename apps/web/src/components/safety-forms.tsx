'use client';

import { IDLE, type FormState } from '@argus/bff';
import { Field, fieldAria, Textarea } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { reportPhishingAction } from '../server/actions/safety';
import { FormAlert, SubmitButton, TextField } from './form-parts';

/** Sahte site bildirimi: adres ve isteğe bağlı not. Gönderilince yalnızca teşekkür görünür. */
export function PhishingReportForm() {
  const t = useTranslations('safety.page');
  const [state, action] = useActionState<FormState, FormData>(reportPhishingAction, IDLE);
  if (state.status === 'success') return <FormAlert state={state} />;
  const noteError = state.fields?.note;
  return (
    <form action={action} className="flex flex-col gap-4" data-testid="phishing-report">
      <FormAlert state={state} />
      <TextField
        name="url"
        label={t('urlLabel')}
        placeholder={t('urlPlaceholder')}
        state={state}
        inputMode="url"
        autoComplete="off"
        required
        minLength={4}
        maxLength={2048}
      />
      <Field id="field-note" label={t('noteLabel')} error={noteError}>
        <Textarea
          name="note"
          rows={3}
          maxLength={1000}
          defaultValue={state.values?.note}
          {...fieldAria('field-note', noteError)}
        />
      </Field>
      <div>
        <SubmitButton>{t('submit')}</SubmitButton>
      </div>
    </form>
  );
}
