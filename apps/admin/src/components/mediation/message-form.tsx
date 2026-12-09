'use client';

import { IDLE, type FormState } from '@argus/bff';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { sendMessageAction } from '../../server/actions/mediation';
import { FormAlert, SubmitButton, TextareaField } from '../form-parts';

/** Üçlü sohbete görevlinin iletisi (alıcı ve satıcıya bildirim gider). */
export function MessageForm({
  market,
  orderId,
}: {
  readonly market: string;
  readonly orderId: string;
}) {
  const t = useTranslations('admin.mediation.chat');
  const [state, action] = useActionState<FormState, FormData>(
    sendMessageAction.bind(null, market, orderId),
    IDLE,
  );
  return (
    <form
      action={action}
      className="flex flex-col gap-3"
      noValidate
      data-testid="mediation-message"
    >
      <FormAlert state={state.status === 'error' ? state : IDLE} />
      <TextareaField name="text" label={t('label')} hint={t('hint')} state={state} rows={3} />
      <div>
        <SubmitButton>{t('send')}</SubmitButton>
      </div>
    </form>
  );
}
