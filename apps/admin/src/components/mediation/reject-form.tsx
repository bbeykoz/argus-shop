'use client';

import { IDLE, type FormState } from '@argus/bff';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { rejectOrderAction } from '../../server/actions/mediation';
import { FormAlert, SubmitButton, TextareaField } from '../form-parts';

/** Hesap doğrulanamadı: gerekçe sohbete yazılır, sipariş alıcıya iade edilir. */
export function RejectForm({
  market,
  orderId,
}: {
  readonly market: string;
  readonly orderId: string;
}) {
  const t = useTranslations('admin.mediation.reject');
  const [state, action] = useActionState<FormState, FormData>(
    rejectOrderAction.bind(null, market, orderId),
    IDLE,
  );
  return (
    <form action={action} className="flex flex-col gap-3" noValidate data-testid="mediation-reject">
      <FormAlert state={state} />
      <TextareaField name="reason" label={t('reason')} hint={t('hint')} state={state} rows={3} />
      <div>
        <SubmitButton variant="danger">{t('submit')}</SubmitButton>
      </div>
    </form>
  );
}
