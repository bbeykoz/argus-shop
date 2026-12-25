'use client';

import { IDLE, type FormState } from '@argus/bff';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { cancelCheckoutAction, payCheckoutAction } from '../../server/actions/cart';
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

/** Ödemeden vazgeçer: ürünler hemen sepete döner, başkaları da satın alabilir. */
export function CancelGroupButton({
  id,
  testId,
  size = 'lg',
}: {
  readonly id: string;
  readonly testId: string;
  readonly size?: 'sm' | 'lg';
}) {
  const t = useTranslations('web.cart');
  const [state, action] = useActionState(
    async (): Promise<FormState> => cancelCheckoutAction(id),
    IDLE as FormState,
  );
  return (
    <form action={action} className="flex flex-col gap-2">
      <FormAlert state={state} />
      <SubmitButton variant="outline" size={size} data-testid={testId}>
        {t('pending.cancel')}
      </SubmitButton>
    </form>
  );
}
