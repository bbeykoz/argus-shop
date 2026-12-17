'use client';

import { IDLE, type FormState } from '@argus/bff';
import { Field, fieldAria, Textarea } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { replyAction } from '../../server/actions/reviews';
import { FormAlert, SubmitButton } from '../form-parts';

/** Satıcının yoruma tek yanıtı (Faz 8i): gönderildikten sonra değiştirilemez. */
export function ReplyForm({ reviewId, max }: { readonly reviewId: string; readonly max: number }) {
  const t = useTranslations('web.reviews.reply');
  const [state, action] = useActionState(replyAction.bind(null, reviewId), IDLE as FormState);
  return (
    <form action={action} className="flex flex-col gap-3" data-testid="review-reply-form">
      <Field
        id="review-reply"
        label={t('label')}
        hint={t('hint', { max })}
        error={state.fields?.text}
      >
        <Textarea
          name="text"
          rows={3}
          maxLength={max}
          required
          defaultValue={state.values?.text ?? ''}
          {...fieldAria('review-reply', state.fields?.text, true)}
        />
      </Field>
      <div>
        <SubmitButton data-testid="review-reply-submit">{t('submit')}</SubmitButton>
      </div>
      <FormAlert state={state} />
    </form>
  );
}
