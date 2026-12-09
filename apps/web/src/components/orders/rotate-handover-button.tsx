'use client';

import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { IDLE, type FormState } from '@argus/bff';
import { rotateHandoverAction } from '../../server/actions/orders';
import { FormAlert, SubmitButton } from '../form-parts';

/** Yeni kod: eski kod geçersiz olur, deneme hakkı sıfırlanır (kod paylaşıldıysa veya kilitlendiyse). */
export function RotateHandoverButton({ orderId }: { readonly orderId: string }) {
  const t = useTranslations('web.orders');
  const [state, action] = useActionState(
    async (): Promise<FormState> => rotateHandoverAction(orderId),
    IDLE as FormState,
  );
  return (
    <form action={action} className="flex flex-col gap-2">
      <FormAlert state={state} />
      <SubmitButton variant="ghost" size="sm" data-testid="handover-rotate">
        {t('handover.rotate')}
      </SubmitButton>
    </form>
  );
}
