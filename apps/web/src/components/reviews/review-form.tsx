'use client';

import { IDLE, type FormState } from '@argus/bff';
import { Field, fieldAria, Textarea } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { RATINGS, type OwnReview } from '../../lib/reviews';
import { reviewAction } from '../../server/actions/reviews';
import { FormAlert, SubmitButton } from '../form-parts';

/**
 * Alıcının değerlendirmesi (Faz 8i, ADR-0061): 1–5 yıldız (radyo düğmeleri, klavyeyle seçilir)
 * ve isteğe bağlı yorum. Düzenlemede mevcut değerler gelir.
 */
export function ReviewForm({
  orderId,
  current,
  commentMax,
  hint,
}: {
  readonly orderId: string;
  readonly current: OwnReview | null;
  readonly commentMax: number;
  readonly hint: string;
}) {
  const t = useTranslations('web.reviews.form');
  const mode = current ? 'edit' : 'create';
  const [state, action] = useActionState(reviewAction.bind(null, orderId, mode), IDLE as FormState);
  const values = state.values ?? {};
  const rating = values.rating ?? (current ? String(current.rating) : '');
  return (
    <form action={action} className="flex flex-col gap-3" data-testid="review-form">
      <fieldset
        className="flex flex-col gap-1.5"
        aria-describedby={state.fields?.rating ? 'review-rating-error' : undefined}
      >
        <legend className="mb-1 text-sm font-medium">{t('rating')}</legend>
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
                defaultChecked={rating === String(star)}
                className="sr-only"
                data-testid={`review-star-${star}`}
              />
              <span aria-hidden className="text-warning-foreground">
                {'★'.repeat(star)}
              </span>
              <span className="sr-only">{t('stars', { count: star })}</span>
            </label>
          ))}
        </div>
        {state.fields?.rating ? (
          <p id="review-rating-error" role="alert" className="text-xs font-medium text-danger">
            {state.fields.rating}
          </p>
        ) : null}
      </fieldset>
      <Field
        id="review-comment"
        label={t('comment')}
        hint={t('commentHint', { max: commentMax })}
        error={state.fields?.comment}
      >
        <Textarea
          name="comment"
          rows={4}
          maxLength={commentMax}
          defaultValue={values.comment ?? current?.comment ?? ''}
          {...fieldAria('review-comment', state.fields?.comment, true)}
        />
      </Field>
      <p className="text-xs text-muted-foreground">{hint}</p>
      <div>
        <SubmitButton data-testid="review-submit">{current ? t('save') : t('submit')}</SubmitButton>
      </div>
      <FormAlert state={state} />
    </form>
  );
}
