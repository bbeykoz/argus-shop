'use client';

import { IDLE, type FormState } from '@argus/bff';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { removeFaqAction } from '../../server/actions/faq';
import { FormAlert, SubmitButton } from '../form-parts';

/** Eklenen soruyu siler ya da hazır soruyu ilk hâline döndürür; önce sorar (ADR-0153). */
export function RemoveFaq({
  segment,
  id,
  builtIn,
}: {
  readonly segment: string;
  readonly id: string;
  readonly builtIn: boolean;
}) {
  const t = useTranslations('admin.faq');
  const [state, run] = useActionState<FormState>(removeFaqAction.bind(null, segment, id), IDLE);
  return (
    <form
      action={run}
      onSubmit={(event) => {
        if (!window.confirm(t(builtIn ? 'resetConfirm' : 'removeConfirm'))) event.preventDefault();
      }}
      className="flex flex-col items-start gap-2 border-t border-border pt-6"
      data-testid="faq-remove"
    >
      <FormAlert state={state} />
      <SubmitButton variant={builtIn ? 'outline' : 'danger'}>
        {t(builtIn ? 'reset' : 'remove')}
      </SubmitButton>
    </form>
  );
}
