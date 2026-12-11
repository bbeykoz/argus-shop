'use client';

import { IDLE, type FormState } from '@argus/bff';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { rejectBusinessAction } from '../../server/actions/users';
import { FormAlert, initial, SubmitButton, TextareaField } from '../form-parts';

/** Ret: gerekçe kullanıcıya gösterilir; kullanıcı düzeltip yeniden gönderebilir (ADR-0052). */
export function BusinessRejectForm({
  market,
  userId,
}: {
  readonly market: string;
  readonly userId: string;
}) {
  const t = useTranslations('admin.businessReviews.reject');
  const [state, action] = useActionState<FormState, FormData>(
    rejectBusinessAction.bind(null, market, userId),
    IDLE,
  );
  return (
    <form action={action} className="flex flex-col gap-3" noValidate data-testid="business-reject">
      <FormAlert state={state} />
      <TextareaField
        name="note"
        label={t('note')}
        hint={t('hint')}
        state={state}
        rows={3}
        defaultValue={initial(state, 'note')}
      />
      <div>
        <SubmitButton variant="outline">{t('submit')}</SubmitButton>
      </div>
    </form>
  );
}
