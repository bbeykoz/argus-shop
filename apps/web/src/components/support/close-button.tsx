'use client';

import { IDLE, type FormState } from '@argus/bff';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { closeTicketAction } from '../../server/actions/support';
import { FormAlert, SubmitButton } from '../form-parts';

/** Kullanıcı sorunun çözüldüğünü söyler ve talebi kapatır. */
export function CloseTicketButton({ ticketId }: { readonly ticketId: string }) {
  const t = useTranslations('web.support.ticket');
  const [state, run] = useActionState<FormState>(closeTicketAction.bind(null, ticketId), IDLE);
  return (
    <form action={run} className="flex flex-col gap-2" data-testid="support-close">
      <div>
        <SubmitButton variant="outline" size="sm" data-testid="support-close-submit">
          {t('close')}
        </SubmitButton>
      </div>
      <p className="text-xs text-muted-foreground">{t('closeHint')}</p>
      <FormAlert state={state} />
    </form>
  );
}
