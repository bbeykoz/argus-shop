'use client';

import { IDLE, type FormState } from '@argus/bff';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { REJECT_CODES } from '../../lib/moderation';
import { rejectListingAction } from '../../server/actions/moderation';
import { FormAlert, SelectField, SubmitButton, TextareaField } from '../form-parts';

/** Hazır nedenle ret; "Diğer"de satıcıya not zorunlu (API denetler). */
export function RejectForm({
  market,
  listingId,
}: {
  readonly market: string;
  readonly listingId: string;
}) {
  const t = useTranslations('admin.moderation.decision');
  const tr = useTranslations('listing.rejectReasons');
  const [state, action] = useActionState<FormState, FormData>(
    rejectListingAction.bind(null, market, listingId),
    IDLE,
  );
  return (
    <form action={action} className="flex flex-col gap-3" noValidate data-testid="reject-form">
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
        <SubmitButton variant="danger">{t('reject')}</SubmitButton>
      </div>
    </form>
  );
}
