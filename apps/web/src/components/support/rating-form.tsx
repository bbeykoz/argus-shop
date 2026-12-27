'use client';

import { IDLE, type FormState } from '@argus/bff';
import { Field, fieldAria, Textarea } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { RATINGS } from '../../lib/reviews';
import { rateTicketAction } from '../../server/actions/support';
import { FormAlert, SubmitButton } from '../form-parts';

/** Süsleme karakteri (anlamı ekran okuyucu metni taşır). */
const STAR = '★';

/** Kapanan talebe memnuniyet puanı (1–5, radyo düğmeleri) ve isteğe bağlı not. */
export function TicketRatingForm({ ticketId }: { readonly ticketId: string }) {
  const t = useTranslations('web.support.rating');
  const [state, action] = useActionState(rateTicketAction.bind(null, ticketId), IDLE as FormState);
  const values = state.values ?? {};
  return (
    <form action={action} className="flex flex-col gap-3" data-testid="support-rating-form">
      <fieldset
        className="flex flex-col gap-1.5"
        aria-describedby={state.fields?.rating ? 'support-rating-error' : undefined}
      >
        <legend className="mb-1 text-sm font-medium">{t('label')}</legend>
        <div className="flex flex-wrap gap-2">
          {RATINGS.map((star) => (
            <label
              key={star}
              className="flex cursor-pointer items-center gap-1 rounded-md border border-border px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/10 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
            >
              <input
                type="radio"
                name="rating"
                value={star}
                defaultChecked={values.rating === String(star)}
                className="sr-only"
                data-testid={`support-star-${star}`}
              />
              <span aria-hidden className="text-warning-foreground">
                {STAR.repeat(star)}
              </span>
              <span className="sr-only">{t('stars', { count: star })}</span>
            </label>
          ))}
        </div>
        {state.fields?.rating ? (
          <p id="support-rating-error" role="alert" className="text-xs font-medium text-danger">
            {state.fields.rating}
          </p>
        ) : null}
      </fieldset>
      <Field id="support-rating-comment" label={t('comment')} error={state.fields?.comment}>
        <Textarea
          name="comment"
          rows={2}
          maxLength={500}
          defaultValue={values.comment ?? ''}
          {...fieldAria('support-rating-comment', state.fields?.comment)}
        />
      </Field>
      <div>
        <SubmitButton data-testid="support-rating-submit">{t('submit')}</SubmitButton>
      </div>
      <FormAlert state={state} />
    </form>
  );
}
