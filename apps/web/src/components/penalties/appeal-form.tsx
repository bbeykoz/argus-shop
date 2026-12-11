'use client';

import { Button, Field, fieldAria, Textarea } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState, useState } from 'react';
import { IDLE, type FormState } from '@argus/bff';
import { appealPenaltyAction } from '../../server/actions/penalties';
import { FormAlert, SubmitButton } from '../form-parts';

/** Yaptırıma itiraz formu: açıklama en az 20 karakter. */
export function PenaltyAppealForm({ penaltyId }: { readonly penaltyId: string }) {
  const t = useTranslations('web.penalties.appeal');
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState(
    appealPenaltyAction.bind(null, penaltyId),
    IDLE as FormState,
  );
  const id = `appeal-${penaltyId}`;
  const error = state.fields?.statement;
  if (!open) {
    return (
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="self-start"
        onClick={() => setOpen(true)}
        data-testid="penalty-appeal-open"
      >
        {t('button')}
      </Button>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-2" data-testid="penalty-appeal-form">
      <Field id={id} label={t('statement')} hint={t('hint')} error={error}>
        <Textarea
          name="statement"
          rows={4}
          minLength={20}
          maxLength={2000}
          required
          defaultValue={state.values?.statement}
          {...fieldAria(id, error, t('hint'))}
          data-testid="penalty-appeal-statement"
        />
      </Field>
      <FormAlert state={state} />
      <div className="flex gap-2">
        <SubmitButton data-testid="penalty-appeal-submit">{t('submit')}</SubmitButton>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
          {t('cancel')}
        </Button>
      </div>
    </form>
  );
}
