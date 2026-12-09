'use client';

import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { IDLE, type FormState } from '@argus/bff';
import { sellerAccountAction } from '../server/actions/verification';
import { FormAlert, SubmitButton } from './form-parts';

/** Satıcı hesabını açar veya (IBAN değiştiyse) günceller. */
export function SellerAccountButton({ active }: { readonly active: boolean }) {
  const t = useTranslations('web.verification.seller');
  const [state, action] = useActionState(
    async (): Promise<FormState> => sellerAccountAction(),
    IDLE as FormState,
  );
  return (
    <form action={action} className="flex flex-col gap-2">
      <FormAlert state={state} />
      <SubmitButton variant={active ? 'outline' : 'trust'} data-testid="seller-account-submit">
        {active ? t('update') : t('open')}
      </SubmitButton>
    </form>
  );
}
