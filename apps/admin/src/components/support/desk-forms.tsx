'use client';

import { IDLE, type FormState } from '@argus/bff';
import { useTranslations } from 'next-intl';
import { useActionState, useState } from 'react';
import {
  SUPPORT_CATEGORIES,
  SUPPORT_PRIORITIES,
  type SupportCategory,
  type SupportPriority,
} from '../../lib/support';
import { deskCloseAction, deskReplyAction, deskUpdateAction } from '../../server/actions/support';
import { CheckboxField, FormAlert, SelectField, SubmitButton, TextareaField } from '../form-parts';

/** Başarılı gönderimden sonra formu boşaltmak için sayaç (anahtar olarak kullanılır). */
function useResetKey(state: FormState): number {
  const [round, setRound] = useState(0);
  const [seen, setSeen] = useState<FormState>(IDLE);
  if (state !== seen) {
    setSeen(state);
    if (state.status === 'success') setRound((n) => n + 1);
  }
  return round;
}

/**
 * Görevli iletisi: kullanıcıya yanıt veya iç not. Yanıt yetkisi yoksa (talep başkasında) yalnızca
 * iç not yazılır.
 */
export function DeskReplyForm({
  market,
  ticketId,
  canReply,
}: {
  readonly market: string;
  readonly ticketId: string;
  readonly canReply: boolean;
}) {
  const t = useTranslations('admin.support.reply');
  const [state, action] = useActionState<FormState, FormData>(
    deskReplyAction.bind(null, market, ticketId),
    IDLE,
  );
  const round = useResetKey(state);
  return (
    <form
      key={round}
      action={action}
      className="flex flex-col gap-3"
      noValidate
      data-testid="desk-reply"
    >
      <TextareaField
        name="body"
        label={t('label')}
        hint={canReply ? t('hint') : t('noteOnly')}
        state={state.status === 'error' ? state : IDLE}
        rows={4}
      />
      {canReply ? (
        <CheckboxField
          name="internal"
          label={t('internal')}
          state={state.status === 'error' ? state : IDLE}
        />
      ) : (
        <input type="hidden" name="internal" value="on" />
      )}
      <div>
        <SubmitButton data-testid="desk-reply-submit">{t('send')}</SubmitButton>
      </div>
      <FormAlert state={state} />
    </form>
  );
}

export function DeskUpdateForm({
  market,
  ticketId,
  priority,
  category,
}: {
  readonly market: string;
  readonly ticketId: string;
  readonly priority: SupportPriority;
  readonly category: SupportCategory;
}) {
  const t = useTranslations('admin.support');
  const ts = useTranslations('support');
  const [state, action] = useActionState<FormState, FormData>(
    deskUpdateAction.bind(null, market, ticketId),
    IDLE,
  );
  return (
    <form action={action} className="flex flex-col gap-3" data-testid="desk-update">
      <SelectField name="priority" label={t('priority')} state={state} defaultValue={priority}>
        {SUPPORT_PRIORITIES.map((p) => (
          <option key={p} value={p}>
            {ts(`priorities.${p}`)}
          </option>
        ))}
      </SelectField>
      <SelectField name="category" label={t('category')} state={state} defaultValue={category}>
        {SUPPORT_CATEGORIES.map((c) => (
          <option key={c} value={c}>
            {ts(`categories.${c}`)}
          </option>
        ))}
      </SelectField>
      <div>
        <SubmitButton variant="outline" size="sm">
          {t('save')}
        </SubmitButton>
      </div>
      <FormAlert state={state} />
    </form>
  );
}

export function DeskCloseForm({
  market,
  ticketId,
}: {
  readonly market: string;
  readonly ticketId: string;
}) {
  const t = useTranslations('admin.support.closeForm');
  const [state, action] = useActionState<FormState, FormData>(
    deskCloseAction.bind(null, market, ticketId),
    IDLE,
  );
  return (
    <form action={action} className="flex flex-col gap-3" noValidate data-testid="desk-close">
      <TextareaField name="body" label={t('label')} hint={t('hint')} state={state} rows={2} />
      <div>
        <SubmitButton variant="outline" size="sm" data-testid="desk-close-submit">
          {t('submit')}
        </SubmitButton>
      </div>
      <FormAlert state={state} />
    </form>
  );
}
