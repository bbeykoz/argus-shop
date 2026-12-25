'use client';

import { IDLE, type FormState } from '@argus/bff';
import { useActionState } from 'react';
import { payCheckoutAction } from '../../server/actions/cart';
import { FormAlert, SubmitButton } from '../form-parts';

/** Ödenmemiş sepetin ödeme sayfasını yeniden açar. */
export function PayGroupButton({ id, label }: { readonly id: string; readonly label: string }) {
  const [state, action] = useActionState(
    async (): Promise<FormState> => payCheckoutAction(id),
    IDLE as FormState,
  );
  return (
    <form action={action} className="flex flex-col gap-2">
      <FormAlert state={state} />
      <SubmitButton variant="trust" size="lg" data-testid="group-pay">
        {label}
      </SubmitButton>
    </form>
  );
}
