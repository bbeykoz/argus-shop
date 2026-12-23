'use client';

import { Button, Field, fieldAria, Textarea } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useActionState, useRef, useState, useTransition } from 'react';
import { IDLE } from '@argus/bff';
import { MESSAGE_REPORT_NOTE_MAX, type MessageReportReason } from '@argus/types';
import { blockUserAction, reportConversationAction } from '../../server/actions/messaging';
import { FormAlert, SubmitButton } from '../form-parts';

/** Ekrandaki sıra: en sık iki sebep önde. */
const REASONS: readonly MessageReportReason[] = [
  'FRAUD',
  'OFF_PLATFORM_PAYMENT',
  'SPAM',
  'HARASSMENT',
  'OTHER',
];

/** Sohbet başlığındaki araçlar: engelle / engeli kaldır, şikâyet et. */
export function ConversationTools({
  conversationId,
  counterpartId,
  blockedByMe,
}: {
  readonly conversationId: string;
  readonly counterpartId: string;
  readonly blockedByMe: boolean;
}) {
  const t = useTranslations('web.messages');
  const tReport = useTranslations('web.report');
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [state, action] = useActionState(reportConversationAction.bind(null, conversationId), IDLE);

  const toggleBlock = () => {
    if (!blockedByMe && !window.confirm(t('blockConfirm'))) return;
    startTransition(async () => {
      const result = await blockUserAction(counterpartId, !blockedByMe);
      setError(result.status === 'error' ? (result.message ?? null) : null);
      router.refresh();
    });
  };

  const noteError = state.fields?.note;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        size="sm"
        variant="ghost"
        disabled={pending}
        onClick={toggleBlock}
        data-testid="block-toggle"
      >
        {blockedByMe ? t('unblock') : t('block')}
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        onClick={() => dialog.current?.showModal()}
        data-testid="conversation-report"
      >
        {t('report')}
      </Button>
      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}
      <dialog
        ref={dialog}
        aria-labelledby="conversation-report-title"
        className="w-[min(32rem,calc(100vw-2rem))] rounded-xl border border-border bg-card p-0 text-foreground backdrop:bg-black/50"
      >
        {state.status === 'success' ? (
          <div className="flex flex-col gap-4 p-6">
            <FormAlert state={state} />
            <Button type="button" variant="outline" onClick={() => dialog.current?.close()}>
              {tReport('close')}
            </Button>
          </div>
        ) : (
          <form action={action} className="flex flex-col gap-4 p-6">
            <h2 id="conversation-report-title" className="text-lg font-semibold">
              {t('reportTitle')}
            </h2>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm font-medium">{t('reportReason')}</legend>
              {REASONS.map((reason) => (
                <label key={reason} className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="reason"
                    value={reason}
                    required
                    defaultChecked={state.values?.reason === reason}
                  />
                  {t(`reasons.${reason}`)}
                </label>
              ))}
            </fieldset>
            <Field id="conversation-report-note" label={t('reportNote')} error={noteError}>
              <Textarea
                name="note"
                rows={3}
                maxLength={MESSAGE_REPORT_NOTE_MAX}
                defaultValue={state.values?.note}
                {...fieldAria('conversation-report-note', noteError)}
              />
            </Field>
            <FormAlert state={state} />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => dialog.current?.close()}>
                {tReport('cancel')}
              </Button>
              <SubmitButton variant="danger">{t('reportSend')}</SubmitButton>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}
