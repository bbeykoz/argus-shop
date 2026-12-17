'use client';

import { IDLE, type FormState } from '@argus/bff';
import { Field, fieldAria, Textarea } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState, useState } from 'react';
import type { AttachmentLimits } from '../../lib/support';
import { replyTicketAction } from '../../server/actions/support';
import { FormAlert, SubmitButton } from '../form-parts';
import { AttachmentField } from './attachment-field';

/** Talebe kullanıcı iletisi; gönderilince form sıfırlanır (anahtar değişir). */
export function TicketReplyForm({
  ticketId,
  limits,
  messageMax,
}: {
  readonly ticketId: string;
  readonly limits: AttachmentLimits;
  readonly messageMax: number;
}) {
  const t = useTranslations('web.support.ticket');
  const [state, action] = useActionState(replyTicketAction.bind(null, ticketId), IDLE as FormState);
  const [busy, setBusy] = useState(false);
  // Başarılı gönderimden sonra alan ve ekler boşalsın: başarı sayısıyla yeniden kurulur.
  const [round, setRound] = useState(0);
  const [seen, setSeen] = useState<FormState>(IDLE);
  if (state !== seen) {
    setSeen(state);
    if (state.status === 'success') setRound((n) => n + 1);
  }
  return (
    <form
      key={round}
      action={action}
      className="flex flex-col gap-3"
      data-testid="support-reply-form"
    >
      <Field id="support-reply" label={t('replyLabel')} error={state.fields?.body}>
        <Textarea
          name="body"
          rows={4}
          maxLength={messageMax}
          required
          defaultValue={state.status === 'error' ? (state.values?.body ?? '') : ''}
          {...fieldAria('support-reply', state.fields?.body)}
        />
      </Field>
      <AttachmentField id="support-reply-files" limits={limits} onBusyChange={setBusy} />
      <div>
        <SubmitButton disabled={busy} data-testid="support-reply-submit">
          {t('send')}
        </SubmitButton>
      </div>
      <FormAlert state={state} />
    </form>
  );
}
