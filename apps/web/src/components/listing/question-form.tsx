'use client';

import { IDLE, type FormState } from '@argus/bff';
import { Field, fieldAria, Textarea } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { answerQuestionAction, askQuestionAction } from '../../server/actions/questions';
import { FormAlert, SubmitButton } from '../form-parts';

/** Soru ya da cevap kutusu (giydirme e3): aynı alan, metinleri ve gittiği işlem farklı. */
export function QuestionForm({
  kind,
  id,
  max,
}: {
  readonly kind: 'form' | 'reply';
  /** `form`: ilan kimliği, `reply`: soru kimliği. */
  readonly id: string;
  readonly max: number;
}) {
  const t = useTranslations(`web.questions.${kind}`);
  const submit = kind === 'form' ? askQuestionAction : answerQuestionAction;
  const [state, action] = useActionState(submit.bind(null, id), IDLE as FormState);
  const field = `question-${kind}-${id}`;
  return (
    <form action={action} className="flex flex-col gap-2" data-testid={`question-${kind}`}>
      <Field id={field} label={t('label')} hint={t('hint', { max })} error={state.fields?.text}>
        <Textarea
          name="text"
          rows={2}
          required
          maxLength={max}
          defaultValue={state.values?.text ?? ''}
          {...fieldAria(field, state.fields?.text, true)}
        />
      </Field>
      <div>
        <SubmitButton size="sm" data-testid={`question-${kind}-submit`}>
          {t('submit')}
        </SubmitButton>
      </div>
      <FormAlert state={state} />
    </form>
  );
}
