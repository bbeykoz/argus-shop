'use client';

import { IDLE, type FormState } from '@argus/bff';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { REJECT_CODES } from '../../lib/moderation';
import { FormAlert, SelectField, SubmitButton, TextareaField } from '../form-parts';

/** İlanı veya videosunu hazır nedenle ret; "Diğer"de satıcıya not zorunlu (API denetler). */
export function RejectForm({
  action: reject,
  label,
  testId = 'reject-form',
}: {
  readonly action: (state: FormState, form: FormData) => Promise<FormState>;
  /** Düğme metni; verilmezse "Reddet". */
  readonly label?: string;
  readonly testId?: string;
}) {
  const t = useTranslations('admin.moderation.decision');
  const tr = useTranslations('listing.rejectReasons');
  const [state, action] = useActionState<FormState, FormData>(reject, IDLE);
  return (
    <form action={action} className="flex flex-col gap-3" noValidate data-testid={testId}>
      <FormAlert state={state} />
      <SelectField name="code" label={t('code')} state={state} defaultValue="PROHIBITED_ITEM">
        {REJECT_CODES.map((code) => (
          <option key={code} value={code}>
            {tr(code)}
          </option>
        ))}
      </SelectField>
      <TextareaField name="note" label={t('note')} hint={t('noteHint')} state={state} rows={3} />
      <div>
        <SubmitButton variant="danger">{label ?? t('reject')}</SubmitButton>
      </div>
    </form>
  );
}
