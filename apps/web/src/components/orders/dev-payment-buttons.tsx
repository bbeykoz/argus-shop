'use client';

import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { IDLE, type FormState } from '@argus/bff';
import { completeDevPaymentAction } from '../../server/actions/orders';
import { FormAlert, SubmitButton } from '../form-parts';

/** Taklit ödeme sonucu: başarılı veya reddedildi (3D Secure ve kart formu yerine). */
export function DevPaymentButtons({ session }: { readonly session: string }) {
  const t = useTranslations('web.orders');
  const [state, action] = useActionState(
    async (_: FormState, form: FormData): Promise<FormState> =>
      completeDevPaymentAction(session, form.get('outcome') === 'failure' ? 'failure' : 'success'),
    IDLE as FormState,
  );
  return (
    <form action={action} className="flex flex-col gap-2">
      <FormAlert state={state} />
      <SubmitButton
        name="outcome"
        value="success"
        variant="trust"
        size="lg"
        data-testid="dev-pay-success"
      >
        {t('dev.success')}
      </SubmitButton>
      <SubmitButton name="outcome" value="failure" variant="outline" data-testid="dev-pay-failure">
        {t('dev.failure')}
      </SubmitButton>
    </form>
  );
}
