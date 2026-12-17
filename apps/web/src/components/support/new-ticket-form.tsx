'use client';

import { IDLE, type FormState } from '@argus/bff';
import { Field, fieldAria, Input, Select, Textarea } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState, useState } from 'react';
import type { AttachmentLimits, SupportCategory } from '../../lib/support';
import { createTicketAction } from '../../server/actions/support';
import { FormAlert, SubmitButton } from '../form-parts';
import { AttachmentField } from './attachment-field';

/** Yeni destek talebi: konu, başlık, açıklama, ekler; sipariş veya ilan bağı gizli alanla. */
export function NewTicketForm({
  categories,
  category,
  link,
  limits,
  subjectMax,
  messageMax,
}: {
  readonly categories: readonly SupportCategory[];
  readonly category: SupportCategory | undefined;
  readonly link: { readonly kind: 'order' | 'listing'; readonly id: string } | null;
  readonly limits: AttachmentLimits;
  readonly subjectMax: number;
  readonly messageMax: number;
}) {
  const t = useTranslations('web.support.form');
  const tc = useTranslations('support.categories');
  const [state, action] = useActionState(createTicketAction, IDLE as FormState);
  const [busy, setBusy] = useState(false);
  const values = state.values ?? {};
  return (
    <form action={action} className="flex flex-col gap-4" data-testid="support-new-form">
      {link ? (
        <input
          type="hidden"
          name={link.kind === 'order' ? 'orderId' : 'listingId'}
          value={link.id}
        />
      ) : null}
      <Field id="support-category" label={t('category')} error={state.fields?.category}>
        <Select
          name="category"
          defaultValue={values.category ?? category ?? ''}
          required
          {...fieldAria('support-category', state.fields?.category)}
        >
          <option value="">{t('categoryPlaceholder')}</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {tc(c)}
            </option>
          ))}
        </Select>
      </Field>
      <Field id="support-subject" label={t('subject')} error={state.fields?.subject}>
        <Input
          name="subject"
          maxLength={subjectMax}
          minLength={3}
          required
          defaultValue={values.subject ?? ''}
          {...fieldAria('support-subject', state.fields?.subject)}
        />
      </Field>
      <Field
        id="support-body"
        label={t('body')}
        hint={t('bodyHint', { max: messageMax })}
        error={state.fields?.body}
      >
        <Textarea
          name="body"
          rows={6}
          maxLength={messageMax}
          required
          defaultValue={values.body ?? ''}
          {...fieldAria('support-body', state.fields?.body, true)}
        />
      </Field>
      <AttachmentField id="support-new-files" limits={limits} onBusyChange={setBusy} />
      <p className="text-xs text-muted-foreground">{t('safety')}</p>
      <div>
        <SubmitButton disabled={busy} data-testid="support-new-submit">
          {t('submit')}
        </SubmitButton>
      </div>
      <FormAlert state={state} />
    </form>
  );
}
